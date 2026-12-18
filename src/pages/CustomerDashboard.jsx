import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  CalendarDays, User, Scissors, MapPin, Clock,
  Search, CheckCircle2, AlertCircle, CalendarCheck,
  XCircle, Hourglass, Banknote, Star, QrCode,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import ConfirmDialog from '../components/ConfirmDialog';
import FadeIn from '../components/FadeIn';
import UpiPaymentScreen from '../components/UpiPaymentScreen';

const TZ = 'Asia/Kolkata';

// ─── helpers ─────────────────────────────────────────────────────────────────

function fmtDateTime(ts) {
  return new Date(ts).toLocaleString('en-IN', {
    timeZone: TZ, weekday: 'short', day: 'numeric',
    month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}
function fmtTime(ts) {
  return new Date(ts).toLocaleString('en-IN', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function canCancel(startAt) {
  return new Date(startAt).getTime() - Date.now() >= 2 * 60 * 60 * 1000;
}

function StatusBadge({ status }) {
  const map = {
    pending:   ['badge-pending',   'Pending'],
    confirmed: ['badge-confirmed', 'Confirmed'],
    cancelled: ['badge-cancelled', 'Cancelled'],
    completed: ['badge-completed', 'Completed'],
  };
  const [cls, label] = map[status] ?? ['', status];
  return <span className={`booking-badge ${cls}`}>{label}</span>;
}

function PaymentBadge({ method, pstatus }) {
  if (pstatus === 'paid')      return <span className="payment-badge paid"><QrCode size={11}/> Paid (UPI)</span>;
  if (pstatus === 'verifying') return <span className="payment-badge verifying"><QrCode size={11}/> Verifying</span>;
  if (method  === 'upi')       return <span className="payment-badge unpaid"><QrCode size={11}/> Awaiting payment</span>;
  return <span className="payment-badge salon"><Banknote size={11}/> Pay at salon</span>;
}

// ─── booking card ─────────────────────────────────────────────────────────────

function BookingCard({ booking, onCancel, onReview, onReviewStaff, onResumeUpi }) {
  const upcoming   = booking.status === 'pending' || booking.status === 'confirmed';
  const completed  = booking.status === 'completed';
  const cancelOk   = upcoming && canCancel(booking.start_at);
  const canReview  = completed && booking.can_review;
  const staffRev   = completed ? booking.staff_review : null;

  const isUpiPending = booking.payment_method === 'upi'
    && booking.payment_status === 'unpaid'
    && booking.expires_at != null
    && new Date(booking.expires_at).getTime() > Date.now();

  const isRejected = isUpiPending && Boolean(booking.payment_rejected_at);
  const isExpiredUpi = booking.payment_method === 'upi'
    && booking.payment_status === 'unpaid'
    && booking.expires_at != null
    && new Date(booking.expires_at).getTime() <= Date.now();
  const tooManyAttempts = (booking.payment_attempts ?? 0) >= 3;

  const refundNote = (booking.payment_status === 'paid' || booking.payment_status === 'verifying')
    && booking.status === 'cancelled'
    ? 'Refund to be arranged by the salon'
    : null;

  return (
    <div className="booking-card">
      {booking.photo_url ? (
        <img src={booking.photo_url} alt={booking.salon_name} className="booking-card-img" />
      ) : (
        <div className="booking-card-img-placeholder"><Scissors size={22} /></div>
      )}

      <div className="booking-card-body">
        <div className="booking-card-header">
          <div>
            <p className="booking-card-salon">{booking.salon_name}</p>
            <p className="booking-card-address">
              <MapPin size={12} /> {booking.salon_address}, {booking.salon_city}
            </p>
          </div>
          <StatusBadge status={booking.status} />
        </div>

        <p className="booking-card-service">
          <Scissors size={13} />
          {booking.service_name}
          <span className="booking-card-duration">
            <Clock size={12} /> {booking.service_duration} min
          </span>
        </p>

        <p className="booking-card-barber">
          <User size={12} />
          Barber: {booking.staff_name ?? 'Any available'}
        </p>

        <p className="booking-card-time">
          <CalendarDays size={13} />
          {fmtDateTime(booking.start_at)} – {fmtTime(booking.end_at)}
        </p>

        <div className="booking-card-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span className="booking-card-price">₹{Number(booking.service_price).toFixed(0)}</span>
            <PaymentBadge method={booking.payment_method} pstatus={booking.payment_status} />
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isExpiredUpi && (
              <span className="payment-badge unpaid" style={{ display:'inline-flex', alignItems:'center', gap:'0.3rem' }}>
                <Clock size={11}/> Slot released
              </span>
            )}
            {isRejected && (
              <span className="payment-badge badge-rejected">
                <AlertCircle size={11}/> Payment not received
              </span>
            )}
            {isUpiPending && (
              tooManyAttempts ? (
                <button type="button" className="btn btn-ghost btn-sm" disabled
                  title="Too many attempts — please pay at the salon">
                  <QrCode size={13}/> Pay again (limit reached)
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm"
                  onClick={() => onResumeUpi(booking)}>
                  <QrCode size={13}/> {isRejected ? 'Pay again' : 'Complete payment'}
                </button>
              )
            )}
            {canReview && (
              <button type="button" className="btn btn-primary btn-sm"
                onClick={() => onReview(booking)}>
                <Star size={13} /> Review the salon
              </button>
            )}
            {staffRev && (
              <button type="button" className="btn btn-primary btn-sm"
                onClick={() => onReviewStaff(booking)}>
                <Star size={13} /> Review {staffRev.staff_name}
              </button>
            )}
            {upcoming && (
              cancelOk ? (
                <button type="button" className="btn btn-danger btn-sm"
                  onClick={() => onCancel(booking)}>
                  <XCircle size={13} /> Cancel
                </button>
              ) : (
                <span className="booking-cancel-hint">
                  <Hourglass size={12} /> Cannot cancel &lt;2 h before
                </span>
              )
            )}
          </div>
        </div>
        {refundNote && (
          <p className="field-hint" style={{ marginTop:'0.5rem', color:'var(--accent)' }}>
            {refundNote}
          </p>
        )}
        {isRejected && (
          <p className="field-hint" style={{ marginTop:'0.25rem', color:'var(--text-dim)' }}>
            The salon couldn&apos;t find your payment. Try again or pay at the salon.
            {booking.payment_attempts > 0 &&
              ` (Attempt ${booking.payment_attempts} of 3)`}
          </p>
        )}
      </div>
    </div>
  );
}

// ─── inline review form ───────────────────────────────────────────────────────

function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  return (
    <div style={{ display: 'inline-flex', gap: '4px' }}>
      {[1,2,3,4,5].map(s => {
        const on = (hover || value) >= s;
        return (
          <button key={s} type="button"
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onClick={() => onChange(s)}
            onMouseEnter={() => setHover(s)}
            onMouseLeave={() => setHover(0)}
            aria-label={`${s} star${s>1?'s':''}`}>
            <Star size={26} fill={on ? 'var(--accent)' : 'none'}
              stroke={on ? 'var(--accent)' : 'var(--text-dim)'} />
          </button>
        );
      })}
    </div>
  );
}

function ReviewForm({ booking, customerId, staffId, staffName, onDone, onCancel }) {
  const [rating,     setRating]     = useState(0);
  const [comment,    setComment]    = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (rating === 0) { setError('Please select a rating.'); return; }
    setSubmitting(true);
    setError('');
    try {
      // Barber reviews and shop reviews are separate, one per booking each.
      const { error: err } = staffId
        ? await supabase.from('staff_reviews').insert({
            staff_id:     staffId,
            business_id:  booking.business_id,
            booking_id:   booking.id,
            customer_id:  customerId,
            rating,
            comment: comment.trim() || null,
          })
        : await supabase.from('reviews').insert({
            business_id: booking.business_id,
            booking_id:  booking.id,
            customer_id: customerId,
            rating,
            comment: comment.trim() || null,
          });
      if (err) throw err;
      onDone();
    } catch (err) {
      setError(err.message || 'Could not submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="write-review-form" onSubmit={handleSubmit}>
      <h4 style={{ marginBottom: '1rem' }}>
        {staffId ? `Review ${staffName}` : 'Review the salon'}
        <span style={{ fontWeight: 400, color: 'var(--text-dim)', marginLeft: '0.4rem' }}>
          · {booking.service_name}
        </span>
      </h4>

      <div className="form-group">
        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Rating</label>
        <StarPicker value={rating} onChange={setRating} />
      </div>

      <div className="form-group" style={{ marginTop: '1rem' }}>
        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>
          Comment (optional)
        </label>
        <textarea
          value={comment}
          onChange={e => setComment(e.target.value.slice(0, 500))}
          placeholder="Share your experience…"
          rows={3}
          className="form-textarea"
        />
        <p className="field-hint" style={{ textAlign: 'right' }}>{500 - comment.length} left</p>
      </div>

      {error && <div className="alert-error"><AlertCircle size={14} /> {error}</div>}

      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
        <button type="submit" className="btn btn-primary" disabled={submitting || rating === 0}>
          {submitting ? 'Submitting…' : 'Submit review'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ─── main ─────────────────────────────────────────────────────────────────────

export default function CustomerDashboard() {
  const { user, profile } = useAuth();
  const reduce = useReducedMotion();
  const navigate = useNavigate();

  const [bookings,     setBookings]     = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState('');
  const [tab,          setTab]          = useState('upcoming');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling,   setCancelling]   = useState(false);
  const [cancelError,  setCancelError]  = useState('');

  // UPI re-entry
  const [upiResumeBooking, setUpiResumeBooking] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // get bookings
      const { data, error: err } = await supabase.rpc('get_my_bookings');
      if (err) throw err;
      const rows = data ?? [];

      // Shop reviewable set (per business) and barber reviewable set (per booking).
      const completedIds = rows
        .filter(b => b.status === 'completed')
        .map(b => b.business_id);
      const uniqueBizIds = [...new Set(completedIds)];

      let reviewable = new Set();
      const staffReviewable = new Map(); // bookingId → { staff_id, staff_name }
      if (uniqueBizIds.length) {
        const checks = await Promise.all(
          uniqueBizIds.map(bizId => Promise.all([
            supabase.rpc('get_reviewable_bookings',      { p_business_id: bizId }),
            supabase.rpc('get_staff_reviewable_bookings', { p_business_id: bizId }),
          ]))
        );
        checks.forEach(([shopRes, staffRes]) => {
          (shopRes.data ?? []).forEach(r => reviewable.add(r.booking_id));
          (staffRes.data ?? []).forEach(r =>
            staffReviewable.set(r.booking_id, { staff_id: r.staff_id, staff_name: r.staff_name }));
        });
      }

      setBookings(rows.map(b => ({
        ...b,
        can_review: reviewable.has(b.id),
        staff_review: staffReviewable.get(b.id) ?? null,
      })));
    } catch (e) {
      setError(e.message || 'Could not load your bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const upcoming = bookings.filter(b => b.status === 'pending' || b.status === 'confirmed');
  const past     = bookings.filter(b => b.status === 'cancelled' || b.status === 'completed');
  const shown    = tab === 'upcoming' ? upcoming : past;

  // Review buttons hop to the salon page with a hash; the page opens the
  // matching form and scrolls to it once the salon has loaded.
  const goReviewSalon = (b) => navigate(`/salons/${b.business_id}#review-salon`);
  const goReviewBarber = (b) => {
    const s = b.staff_review;
    if (s) navigate(`/salons/${b.business_id}#review-barber-${s.staff_id}`);
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError('');
    try {
      const { error: err } = await supabase.rpc('cancel_booking', { p_booking_id: cancelTarget.id });
      if (err) throw err;
      setCancelTarget(null);
      await load();
    } catch (e) {
      setCancelError(e.message || 'Could not cancel booking.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="dash-wrap">
      <div className="container">
        <motion.div
          className="dash-head"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="dash-avatar"><User size={26} /></span>
          <div>
            <p className="eyebrow" style={{ marginBottom: '0.35rem' }}>My Bookings</p>
            <h2 style={{ marginBottom: 0 }}>Welcome back, {profile?.full_name || 'there'}</h2>
            <p className="dash-role preview-chip">
              <CalendarDays size={13} /> Customer account
            </p>
          </div>
        </motion.div>

        {/* UPI resume / rejection screen */}
        {upiResumeBooking && (
          <FadeIn>
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <UpiPaymentScreen
                bookingId={upiResumeBooking.id}
                isDemo={false}
                initialPaymentAttempts={upiResumeBooking.payment_attempts ?? 0}
                initialRejected={Boolean(upiResumeBooking.payment_rejected_at)}
                onVerifying={() => { setUpiResumeBooking(null); load(); }}
                onPaid={() => { setUpiResumeBooking(null); load(); }}
                onSwitchedToSalon={() => { setUpiResumeBooking(null); load(); }}
                onChooseAnother={() => setUpiResumeBooking(null)}
              />
            </div>
          </FadeIn>
        )}

        {/* Tabs */}
        <div className="tabs" role="tablist" aria-label="Booking sections">
          {[
            { key: 'upcoming', label: `Upcoming (${upcoming.length})` },
            { key: 'past',     label: `Past (${past.length})`         },
          ].map(({ key, label }) => (
            <button key={key} type="button" role="tab"
              aria-selected={tab === key}
              className={`tab-btn${tab === key ? ' active' : ''}`}
              onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="alert-error">
            <AlertCircle size={16} /> {error}
            <button type="button" className="btn btn-ghost btn-sm"
              style={{ marginLeft: 'auto' }} onClick={load}>Retry</button>
          </div>
        )}
        {cancelError && (
          <div className="alert-error"><AlertCircle size={16} /> {cancelError}</div>
        )}

        {loading && (
          <div className="loading-screen" style={{ minHeight: '24vh' }}>
            <span className="loading-dot" />
          </div>
        )}

        {!loading && !error && (
          shown.length === 0 ? (
            <FadeIn>
              <div className="empty-state" style={{ padding: '3rem 1rem' }}>
                {tab === 'upcoming'
                  ? <><CalendarCheck size={30}/><h3>No upcoming bookings</h3><p>Find a salon and book your next appointment.</p></>
                  : <><CalendarDays size={30}/><h3>No past bookings yet</h3><p>Your booking history will appear here.</p></>
                }
                <Link to="/salons" className="btn btn-primary btn-sm" style={{ marginTop: '1rem' }}>
                  <Search size={15} /> Find a salon
                </Link>
              </div>
            </FadeIn>
          ) : (
            <div className="booking-list">
              {shown.map((b, i) => (
                <FadeIn key={b.id} delay={i * 0.05}>
                  <BookingCard
                    booking={b}
                    onCancel={setCancelTarget}
                    onReview={goReviewSalon}
                    onReviewStaff={goReviewBarber}
                    onResumeUpi={setUpiResumeBooking}
                  />
                </FadeIn>
              ))}
            </div>
          )
        )}

        <ConfirmDialog
          open={Boolean(cancelTarget)}
          title="Cancel this booking?"
          message={cancelTarget
            ? `Cancel ${cancelTarget.service_name} at ${cancelTarget.salon_name} on ${fmtDateTime(cancelTarget.start_at)}?`
            : ''}
          confirmLabel="Yes, cancel it"
          busy={cancelling}
          onConfirm={handleCancelConfirm}
          onCancel={() => { setCancelTarget(null); setCancelError(''); }}
        />
      </div>
    </div>
  );
}
