import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays, CheckCircle2, XCircle, Clock, AlertCircle,
  RefreshCw, ChevronDown, Filter, Banknote, QrCode,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../ConfirmDialog';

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
function fmtDateInput(ts) {
  // yyyy-mm-dd in IST
  const d = new Date(new Date(ts).toLocaleString('en-US', { timeZone: TZ }));
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function todayIST() {
  return fmtDateInput(new Date().toISOString());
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
  if (pstatus === 'paid')       return <span className="payment-badge paid"><QrCode size={11}/> Paid (UPI)</span>;
  if (pstatus === 'verifying')  return <span className="payment-badge verifying"><QrCode size={11}/> Verifying</span>;
  if (method  === 'upi')        return <span className="payment-badge unpaid"><QrCode size={11}/> Awaiting payment</span>;
  return <span className="payment-badge salon"><Banknote size={11}/> Pay at salon</span>;
}

// ─── single booking row ───────────────────────────────────────────────────────

function BookingRow({ booking, onAction }) {
  const { status, start_at, end_at } = booking;
  const isPast   = new Date(start_at) < new Date();
  const canConfirm  = status === 'pending';
  const canCancel   = status === 'pending' || status === 'confirmed';
  const canComplete = status === 'confirmed' && isPast;
  const isUpiVerifying = booking.payment_method === 'upi' && booking.payment_status === 'verifying';
  const isUpiAwaiting  = booking.payment_method === 'upi'
    && (booking.payment_status === 'unpaid' || booking.payment_status === 'verifying');
  const isRejected = booking.payment_method === 'upi'
    && booking.payment_status === 'unpaid'
    && Boolean(booking.payment_rejected_at);

  return (
    <div className={`owner-booking-row status-${status}`}>
      <div className="obr-time">
        <CalendarDays size={13} className="text-accent" />
        <span>{fmtDateTime(start_at)}</span>
        <span className="obr-end">– {fmtTime(end_at)}</span>
      </div>
      <div className="obr-main">
        <div className="obr-top">
          <span className="obr-service">{booking.service_name}</span>
          <span className="obr-price">₹{Number(booking.service_price).toFixed(0)}</span>
        </div>
        <div className="obr-meta">
          <span className="obr-customer">{booking.customer_name}</span>
          <span className="staff-chip">
            {booking.staff_photo_url
              ? <img src={booking.staff_photo_url} alt="" className="staff-chip-img" />
              : <span className="staff-avatar-dot" style={{ width: 18, height: 18, fontSize: 9 }}>
                  {String(booking.staff_name || '?').charAt(0).toUpperCase()}
                </span>}
            {booking.staff_name ?? 'Unassigned'}
          </span>
          <span className="obr-dur"><Clock size={11}/> {booking.service_duration} min</span>
        </div>
        <div className="obr-badges">
          <StatusBadge status={status} />
          <PaymentBadge method={booking.payment_method} pstatus={booking.payment_status} />
        </div>
      </div>
      <div className="obr-actions">
        {isUpiVerifying && (
          <>
            <p className="field-hint" style={{ margin:'0 0 0.4rem', fontSize:'0.78rem', color:'var(--text-dim)' }}>
              Check your UPI app for the amount and reference before marking paid.
              {(booking.payment_attempts ?? 0) > 0 &&
                ` Attempt ${booking.payment_attempts} of 3.`}
            </p>
            <button type="button" className="btn btn-primary btn-sm"
              onClick={() => onAction(booking, 'mark_paid')}>
              <CheckCircle2 size={13}/> Mark as paid
            </button>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => onAction(booking, 'not_received')}>
              Payment not received
            </button>
          </>
        )}
        {isRejected && (
          <span className="field-hint" style={{ fontSize:'0.78rem', color:'var(--text-dim)' }}>
            Customer can retry or pay at salon
            {(booking.payment_attempts ?? 0) > 0 &&
              ` · Attempt ${booking.payment_attempts} of 3`}
          </span>
        )}
        {canConfirm && !isUpiAwaiting && (
          <button type="button" className="btn btn-primary btn-sm"
            onClick={() => onAction(booking, 'confirmed')}>
            <CheckCircle2 size={13}/> Confirm
          </button>
        )}
        {canComplete && (
          <button type="button" className="btn btn-sm btn-success"
            onClick={() => onAction(booking, 'completed')}>
            <CheckCircle2 size={13}/> Complete
          </button>
        )}
        {canCancel && (
          <button type="button" className="btn btn-danger btn-sm"
            onClick={() => onAction(booking, 'cancelled')}>
            <XCircle size={13}/> Cancel
          </button>
        )}
      </div>
    </div>
  );
}

// ─── today timeline ───────────────────────────────────────────────────────────

function TodayTimeline({ bookings, onAction, groupByBarber }) {
  const today = todayIST();
  const todays = bookings.filter(b => {
    const d = new Date(b.start_at).toLocaleString('en-US', { timeZone: TZ });
    return fmtDateInput(new Date(d).toISOString()) === today;
  });

  if (todays.length === 0) {
    return (
      <div className="empty-state" style={{ padding: '2rem 1rem' }}>
        <CalendarDays size={26} />
        <h3>No bookings today</h3>
        <p>Check back tomorrow or view all bookings below.</p>
      </div>
    );
  }

  const renderRows = (rows) => (
    <div className="timeline-list">
      {rows.map(b => <BookingRow key={b.id} booking={b} onAction={onAction} />)}
    </div>
  );

  if (groupByBarber) {
    const groups = new Map();
    todays.forEach(b => {
      const key = b.staff_name ?? 'Unassigned';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    });
    const sortedKeys = [...groups.keys()].sort((a, b2) => a.localeCompare(b2));
    return (
      <div className="today-timeline">
        <h3 style={{ marginBottom: '1rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <CalendarDays size={16} className="text-accent" /> Today · by barber
        </h3>
        {sortedKeys.map(name => (
          <div key={name} className="timeline-group">
            <p className="timeline-group-name">{name}</p>
            {renderRows(groups.get(name))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="today-timeline">
      <h3 style={{ marginBottom: '1rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
        <CalendarDays size={16} className="text-accent" /> Today
      </h3>
      {renderRows(todays)}
    </div>
  );
}

// ─── main ─────────────────────────────────────────────────────────────────────

export default function BookingsTab({ business }) {
  const [bookings, setBookings]       = useState([]);
  const [loading, setLoading]         = useState(true);
  const [loadError, setLoadError]     = useState('');

  const [filterStatus, setFilterStatus] = useState('');
  const [filterFrom,   setFilterFrom]   = useState('');
  const [filterTo,     setFilterTo]     = useState('');

  const [team,         setTeam]         = useState([]);   // barbers for the filter
  const [staffFilter,  setStaffFilter]  = useState('');  // '' = all barbers
  const [groupByBarber, setGroupByBarber] = useState(false);

  const [actionTarget, setActionTarget] = useState(null); // { booking, newStatus }
  const [acting, setActing]             = useState(false);
  const [actionError, setActionError]   = useState('');
  const [actionBanner, setActionBanner] = useState('');

  const load = useCallback(async () => {
    if (!business?.id) return;
    setLoading(true);
    setLoadError('');
    try {
      const params = {};
      if (filterStatus) params.p_status = filterStatus;
      if (staffFilter)  params.p_staff_id = staffFilter;
      if (filterFrom)   params.p_from   = new Date(filterFrom).toISOString();
      if (filterTo) {
        const to = new Date(filterTo);
        to.setHours(23, 59, 59, 999);
        params.p_to = to.toISOString();
      }
      const [bkRes, teamRes] = await Promise.all([
        supabase.rpc('owner_get_bookings', params),
        supabase.from('staff').select('id,name').eq('business_id', business.id).order('name'),
      ]);
      if (bkRes.error) throw bkRes.error;
      if (teamRes.error) throw teamRes.error;
      setBookings(bkRes.data ?? []);
      setTeam(teamRes.data ?? []);
    } catch (err) {
      setLoadError(err.message || 'Could not load bookings.');
    } finally {
      setLoading(false);
    }
  }, [business?.id, filterStatus, filterFrom, filterTo, staffFilter]);

  useEffect(() => { load(); }, [load]);

  const handleAction = (booking, newStatus) => {
    setActionTarget({ booking, newStatus });
    setActionError('');
  };

  const confirmAction = async () => {
    if (!actionTarget) return;
    setActing(true);
    setActionError('');
    try {
      if (actionTarget.newStatus === 'mark_paid') {
        const { error } = await supabase.rpc('owner_set_payment_status', {
          p_booking_id: actionTarget.booking.id,
          p_status: 'paid',
        });
        if (error) throw error;
        setActionTarget(null);
        setActionBanner('Payment marked as paid.');
      } else if (actionTarget.newStatus === 'not_received') {
        const { error } = await supabase.rpc('owner_set_payment_status', {
          p_booking_id: actionTarget.booking.id,
          p_status: 'unpaid',
        });
        if (error) throw error;
        setActionTarget(null);
        setActionBanner('Booking returned to Awaiting payment.');
      } else {
        const { error } = await supabase.rpc('owner_set_booking_status', {
          p_booking_id: actionTarget.booking.id,
          p_status:     actionTarget.newStatus,
        });
        if (error) throw error;
        setActionTarget(null);
        const labels = { confirmed:'Booking confirmed.', cancelled:'Booking cancelled.', completed:'Booking marked completed.' };
        setActionBanner(labels[actionTarget.newStatus] ?? 'Done.');
      }
      await load();
    } catch (err) {
      setActionError(err.message || 'Action failed.');
    } finally {
      setActing(false);
    }
  };

  const actionLabel = actionTarget
    ? ({
        confirmed: 'Confirm booking', cancelled: 'Cancel booking',
        completed: 'Mark as completed',
        mark_paid: 'Mark as paid',
        not_received: 'Payment not received',
      }[actionTarget.newStatus] ?? '')
    : '';
  const actionMsg = actionTarget
    ? ({
        confirmed: `Confirm ${actionTarget.booking.service_name} for ${actionTarget.booking.customer_name}?`,
        cancelled: `Cancel ${actionTarget.booking.service_name} for ${actionTarget.booking.customer_name}? This cannot be undone.`,
        completed: `Mark ${actionTarget.booking.service_name} for ${actionTarget.booking.customer_name} as completed?`,
        mark_paid: `Confirm you received UPI payment for ${actionTarget.booking.service_name}? Check your UPI app first.`,
        not_received: `Mark payment as not received? The booking will return to Awaiting payment.`,
      }[actionTarget.newStatus] ?? '')
    : '';

  return (
    <div>
      <div className="section-head" style={{ marginBottom: '1.5rem' }}>
        <p className="eyebrow">Bookings</p>
        <h2>Manage appointments</h2>
      </div>

      {actionBanner && (
        <div className="alert-success" style={{ marginBottom: '1rem' }}>
          <CheckCircle2 size={16} /> {actionBanner}
        </div>
      )}
      {actionError && (
        <div className="alert-error" style={{ marginBottom: '1rem' }}>
          <AlertCircle size={16} /> {actionError}
        </div>
      )}

      {/* Today section */}
      {!loading && !loadError && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
          <label className="switch" title="Group today's timeline by barber">
            <input type="checkbox" checked={groupByBarber}
              onChange={e => setGroupByBarber(e.target.checked)} />
            <span className="switch-track"><span className="switch-knob" /></span>
            <span className="switch-label">Group by barber</span>
          </label>
        </div>
      )}
      {!loading && !loadError && (
        <TodayTimeline bookings={bookings} onAction={handleAction} groupByBarber={groupByBarber} />
      )}

      {/* Filters */}
      <div className="bookings-filters">
        <div className="filter-group">
          <Filter size={14} className="text-accent" />
          <select
            value={filterStatus}
            onChange={e => { setFilterStatus(e.target.value); setActionBanner(''); }}
            className="filter-select"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
            <option value="completed">Completed</option>
          </select>
        </div>
        <div className="filter-group">
          <label className="filter-label">From</label>
          <input type="date" value={filterFrom}
            onChange={e => { setFilterFrom(e.target.value); setActionBanner(''); }}
            className="filter-date" />
        </div>
        <div className="filter-group">
          <label className="filter-label">To</label>
          <input type="date" value={filterTo}
            onChange={e => { setFilterTo(e.target.value); setActionBanner(''); }}
            className="filter-date" />
        </div>
        <div className="filter-group">
          <label className="filter-label">Barber</label>
          <select
            value={staffFilter}
            onChange={e => { setStaffFilter(e.target.value); setActionBanner(''); }}
            className="filter-select"
          >
            <option value="">All barbers</option>
            {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* All bookings list */}
      <div style={{ marginTop: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem' }}>
          All bookings
          {!loading && <span style={{ color:'var(--text-dim)', fontWeight:400, marginLeft:'0.5rem', fontSize:'0.9rem' }}>
            ({bookings.length})
          </span>}
        </h3>

        {loadError && (
          <div className="alert-error">
            <AlertCircle size={16} /> {loadError}
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft:'auto' }} onClick={load}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {loading && (
          <div className="loading-screen" style={{ minHeight: '20vh' }}>
            <span className="loading-dot" />
          </div>
        )}

        {!loading && !loadError && bookings.length === 0 && (
          <div className="empty-state" style={{ padding: '2.5rem 1rem' }}>
            <CalendarDays size={28} />
            <h3>No bookings found</h3>
            <p>Adjust the filters above or wait for customers to book.</p>
          </div>
        )}

        {!loading && !loadError && bookings.length > 0 && (
          <div className="owner-booking-list">
            {bookings.map(b => (
              <BookingRow key={b.id} booking={b} onAction={handleAction} />
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={actionLabel}
        message={actionMsg}
        confirmLabel={actionLabel}
        busy={acting}
        onConfirm={confirmAction}
        onCancel={() => { setActionTarget(null); setActionError(''); }}
      />
    </div>
  );
}
