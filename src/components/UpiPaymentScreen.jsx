import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Copy, Smartphone, CheckCircle2, AlertCircle, Clock,
  ArrowLeft, Loader2, RefreshCw, Banknote,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import ConfirmDialog from './ConfirmDialog';

const POLL_MS   = 15_000;  // poll booking status every 15 s while screen is open
const MAX_TRIES = 3;

function safe(s) { return String(s ?? ''); }

function upiUri(upiId, name, amount, ref) {
  return (
    'upi://pay'
    + `?pa=${encodeURIComponent(safe(upiId))}`
    + `&pn=${encodeURIComponent(safe(name))}`
    + `&am=${encodeURIComponent(Number(amount).toFixed(2))}`
    + `&cu=INR`
    + `&tn=${encodeURIComponent('Nextcut ' + safe(ref))}`
  );
}

// ─── UPI app deep-link button ─────────────────────────────────────────────────
// On Android/iOS the upi:// scheme opens the installed UPI app chooser.
// On desktop/PC it silently fails, so we detect the platform and show a
// clear note instead of an invisible broken link.

function isMobile() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function UpiAppButton({ uri }) {
  const [attempted, setAttempted] = useState(false);
  const mobile = isMobile();

  if (!mobile) {
    return (
      <div className="upi-desktop-note">
        <Smartphone size={15} />
        <span>
          Open this page on your phone to pay directly through your UPI app,
          or scan the QR code with any UPI app.
        </span>
      </div>
    );
  }

  return (
    <a
      href={uri}
      className="btn btn-ghost btn-block upi-app-btn"
      onClick={() => setAttempted(true)}
      /* rel="noopener" keeps the page alive while the UPI app is in the
         foreground, so the customer can come back and tap "I've paid". */
      rel="noopener noreferrer"
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
        <Smartphone size={16} />
        {attempted ? 'Open UPI app again' : 'Pay with UPI app'}
      </span>
    </a>
  );
}

function Countdown({ expiresAt, onExpired }) {
  const calcRemaining = useCallback(() => {
    if (!expiresAt) return 15 * 60;
    return Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
  }, [expiresAt]);

  const [remaining, setRemaining] = useState(calcRemaining);

  // Re-seed from expiresAt whenever it changes (new hold after rejection).
  useEffect(() => {
    const r = calcRemaining();
    setRemaining(r);
    if (r <= 0) { onExpired?.(); return; }
  }, [expiresAt, calcRemaining, onExpired]);

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining(r => {
        if (r <= 1) { clearInterval(id); onExpired?.(); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [remaining, onExpired]);

  const m = String(Math.floor(remaining / 60)).padStart(2, '0');
  const s = String(remaining % 60).padStart(2, '0');
  return (
    <span className={`upi-countdown${remaining < 120 ? ' urgent' : ''}`}>
      <Clock size={14} /> {m}:{s} remaining
    </span>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

export default function UpiPaymentScreen({
  bookingId,
  isDemo,
  demoService,
  initialPaymentAttempts = 0,
  initialRejected = false,
  onVerifying,
  onPaid,
  onChooseAnother,
  onSwitchedToSalon,
}) {
  const [details, setDetails]   = useState(null);
  const [loading, setLoading]   = useState(!isDemo);
  const [fetchErr, setFetchErr] = useState('');
  const [sending, setSending]   = useState(false);
  const [sendErr, setSendErr]   = useState('');
  const [sent, setSent]         = useState(false);
  const [expired, setExpired]   = useState(false);
  const [rejected, setRejected] = useState(initialRejected); // owner said "not received"
  const [attempts, setAttempts] = useState(initialPaymentAttempts);
  const [copied, setCopied]     = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchErr, setSwitchErr] = useState('');
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const copyTimer = useRef(null);
  const pollTimer = useRef(null);

  // ── load / reload details from server ──
  const fetchDetails = useCallback(async (cancelled = { v: false }) => {
    if (isDemo) {
      setDetails({
        upi_id: 'demo@upi', upi_name: 'Nextcut Demo',
        amount: demoService?.price ?? 0, reference: 'DEMO0000',
        expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
        payment_attempts: 0,
      });
      setLoading(false);
      return;
    }
    setFetchErr('');
    const { data, error } = await supabase.rpc('get_payment_details', {
      p_booking_id: bookingId,
    });
    if (cancelled.v) return;
    if (error) { setFetchErr(error.message || 'Could not load payment details.'); setLoading(false); return; }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) { setFetchErr('Payment details not available.'); setLoading(false); return; }
    setDetails({
      upi_id:    row.upi_id,
      upi_name:  row.upi_name,
      amount:    row.amount,
      reference: row.reference,
      expires_at: row.expires_at,
      payment_attempts: row.payment_attempts ?? 0,
    });
    setAttempts(row.payment_attempts ?? 0);
    setLoading(false);
  }, [bookingId, isDemo, demoService?.price]);

  useEffect(() => {
    const c = { v: false };
    setLoading(!isDemo);
    fetchDetails(c);
    return () => { c.v = true; };
  }, [fetchDetails, isDemo]);

  // ── poll booking status every 15 s while the screen is open ──
  useEffect(() => {
    if (isDemo || sent || expired) return;
    const poll = async () => {
      if (!bookingId) return;
      const { data } = await supabase
        .from('bookings')
        .select('payment_status, payment_rejected_at, expires_at, payment_attempts')
        .eq('id', bookingId)
        .single();
      if (!data) return;
      if (data.payment_status === 'paid') { onPaid?.(); return; }
      if (data.payment_status === 'unpaid' && data.payment_rejected_at) {
        setRejected(true);
        setAttempts(data.payment_attempts ?? 0);
        // Reload the details to get the updated expires_at (+30 min).
        fetchDetails({ v: false });
      }
    };
    pollTimer.current = setInterval(poll, POLL_MS);
    return () => clearInterval(pollTimer.current);
  }, [bookingId, isDemo, sent, expired, onPaid, fetchDetails]);

  // ── copy UPI ID ──
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(safe(details?.upi_id));
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch { /* unavailable */ }
  };

  // ── "I've paid" ──
  const handlePaid = async () => {
    if (isDemo) {
      setSent(true);
      onVerifying?.();
      return;
    }
    if (attempts >= MAX_TRIES) return;
    setSending(true);
    setSendErr('');
    try {
      const { error } = await supabase.rpc('customer_mark_payment_sent', {
        p_booking_id: bookingId,
      });
      if (error) throw error;
      setRejected(false);
      setSent(true);
      onVerifying?.();
    } catch (err) {
      setSendErr(err.message || 'Could not confirm. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // ── "Pay at salon instead" ──
  const handleSwitch = async () => {
    setConfirmSwitch(false);
    if (isDemo) { onSwitchedToSalon?.(); return; }
    setSwitching(true);
    setSwitchErr('');
    try {
      const { error } = await supabase.rpc('customer_switch_to_pay_at_salon', {
        p_booking_id: bookingId,
      });
      if (error) throw error;
      onSwitchedToSalon?.();
    } catch (err) {
      setSwitchErr(err.message || 'Could not switch to pay at salon.');
    } finally {
      setSwitching(false);
    }
  };

  // ─── screens ─────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="upi-screen">
        <Loader2 size={28} className="spin" />
        <p className="field-hint">Loading payment details…</p>
      </div>
    );
  }

  if (fetchErr) {
    return (
      <div className="upi-screen">
        <div className="alert-error"><AlertCircle size={15} /> {fetchErr}</div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onChooseAnother}>
          <ArrowLeft size={14} /> Choose another slot
        </button>
      </div>
    );
  }

  if (expired) {
    return (
      <div className="upi-screen upi-expired">
        <Clock size={36} className="upi-expired-icon" />
        <h3>Time&apos;s up</h3>
        <p>The hold expired and the slot was released.</p>
        <button type="button" className="btn btn-primary" onClick={onChooseAnother}>
          Choose another slot
        </button>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="upi-screen upi-sent">
        <span className="booking-confirmed-icon"><CheckCircle2 size={32} /></span>
        <h3>Payment is being verified</h3>
        <p>
          {isDemo
            ? 'Demo mode — no real money moved.'
            : 'The salon will confirm your payment in their UPI app.'}
        </p>
        <p className="field-hint">Your booking remains Pending until the salon confirms it.</p>
      </div>
    );
  }

  const uri = upiUri(details.upi_id, details.upi_name, details.amount, details.reference);
  const tooManyAttempts = attempts >= MAX_TRIES;

  return (
    <div className="upi-screen">
      {isDemo && (
        <div className="alert-warning" style={{ marginBottom: '1rem' }}>
          Demo payment — no real money, no real UPI account.
        </div>
      )}

      {/* Rejection notice */}
      {rejected && (
        <div className="upi-rejection-notice">
          <AlertCircle size={16} />
          <div>
            <p><strong>Payment not received</strong></p>
            <p>The salon couldn&apos;t find your payment. You can try again or pay at the salon.</p>
            {attempts > 0 && (
              <p className="field-hint" style={{ margin: 0 }}>
                Attempt {attempts} of {MAX_TRIES}
              </p>
            )}
          </div>
        </div>
      )}

      <p className="upi-label">Scan to pay with any UPI app</p>

      <div className="upi-qr-wrap">
        <QRCodeSVG
          value={uri}
          size={200}
          bgColor="transparent"
          fgColor="currentColor"
          level="M"
          aria-label={`UPI QR code for ${safe(details.upi_name)}`}
        />
      </div>

      <div className="upi-details">
        <div className="upi-row">
          <span className="upi-row-label">Pay to</span>
          <span className="upi-row-value">{safe(details.upi_name)}</span>
        </div>
        <div className="upi-row">
          <span className="upi-row-label">UPI ID</span>
          <span className="upi-row-value upi-id">
            {safe(details.upi_id)}
            <button type="button" className="btn btn-ghost btn-sm upi-copy"
              onClick={handleCopy} aria-label="Copy UPI ID">
              <Copy size={13} /> {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
        </div>
        <div className="upi-row">
          <span className="upi-row-label">Amount</span>
          <span className="upi-row-value upi-amount">₹{Number(details.amount).toFixed(2)}</span>
        </div>
        <div className="upi-row">
          <span className="upi-row-label">Reference</span>
          <span className="upi-row-value">{safe(details.reference).toUpperCase()}</span>
        </div>
      </div>

      <Countdown expiresAt={details.expires_at} onExpired={() => setExpired(true)} />
      <p className="field-hint upi-keep">Don&apos;t close this page until you&apos;ve paid.</p>

      {/* Phone-only deep link. On desktop the upi:// scheme is unavailable;
          we detect it and show a plain explanation instead of a broken link. */}
      <UpiAppButton uri={uri} />

      {sendErr && (
        <div className="alert-error" style={{ marginTop: '0.75rem' }}>
          <AlertCircle size={14} /> {sendErr}
        </div>
      )}
      {switchErr && (
        <div className="alert-error" style={{ marginTop: '0.75rem' }}>
          <AlertCircle size={14} /> {switchErr}
        </div>
      )}

      {tooManyAttempts ? (
        <div className="alert-warning" style={{ marginTop: '0.75rem', textAlign:'center' }}>
          <AlertCircle size={14} /> Too many attempts — please pay at the salon instead.
        </div>
      ) : (
        <button type="button" className="btn btn-primary btn-block upi-paid-btn"
          disabled={sending || switching} onClick={handlePaid}>
          <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
            {sending
              ? <><Loader2 size={15} className="spin" /> Confirming…</>
              : rejected
                ? <><RefreshCw size={15} /> Pay again &amp; confirm</>
                : <><CheckCircle2 size={15} /> I&apos;ve paid</>}
          </span>
        </button>
      )}

      <button type="button" className="btn btn-ghost btn-block"
        style={{ marginTop: '0.5rem' }}
        disabled={sending || switching}
        onClick={() => setConfirmSwitch(true)}>
        <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
          <Banknote size={15} /> Pay at salon instead
        </span>
      </button>

      <ConfirmDialog
        open={confirmSwitch}
        title="Switch to Pay at salon?"
        message="Your slot stays reserved. You'll pay when you arrive. This cannot be undone."
        confirmLabel="Yes, pay at salon"
        busy={switching}
        onConfirm={handleSwitch}
        onCancel={() => setConfirmSwitch(false)}
      />
    </div>
  );
}
