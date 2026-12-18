import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays, Clock, AlertCircle, LogIn, ArrowRight,
  Sun, Sunset, Moon, CheckCircle2, CalendarCheck,
  Banknote, RefreshCw, Wallet, Users, User, QrCode,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import UpiPaymentScreen from './UpiPaymentScreen';

const TZ   = 'Asia/Kolkata';
const STEP = 15;
const PENDING_SLOT_KEY = 'nextcut_pending_slot';

// ─── date helpers ────────────────────────────────────────────────────────────

function buildDateWindow(days = 14) {
  const result = [];
  const nowIST = new Date(new Date().toLocaleString('en-US', { timeZone: TZ }));
  for (let i = 0; i < days; i++) {
    const d = new Date(nowIST);
    d.setDate(d.getDate() + i);
    result.push(
      `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
    );
  }
  return result;
}

function isoWeekday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function timeToMin(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

function minToLabel(min) {
  const h24 = Math.floor(min / 60), m = min % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12  = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
}

function buildISTTimestamp(dateStr, minOfDay) {
  const h = String(Math.floor(minOfDay/60)).padStart(2,'0');
  const m = String(minOfDay%60).padStart(2,'0');
  return `${dateStr}T${h}:${m}:00+05:30`;
}

function nowISTMinutes() {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: TZ }));
  return ist.getHours() * 60 + ist.getMinutes();
}

function fmtDate(dateStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, mo-1, d)).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}

function splitDate(dateStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo-1, d));
  return {
    dayName: dt.toLocaleDateString('en-IN', { weekday:'short', timeZone:'UTC' }).toUpperCase(),
    dayNum:  dt.toLocaleDateString('en-IN', { day:'numeric',   timeZone:'UTC' }),
    monName: dt.toLocaleDateString('en-IN', { month:'short',   timeZone:'UTC' }).toUpperCase(),
  };
}

function groupByPeriod(minutes) {
  const morning = [], afternoon = [], evening = [];
  minutes.forEach(t => {
    const h = Math.floor(t / 60);
    if (h >= 6  && h < 12) morning.push(t);
    else if (h >= 12 && h < 17) afternoon.push(t);
    else evening.push(t);
  });
  return { morning, afternoon, evening };
}

// ─── slot persistence ─────────────────────────────────────────────────────────

function savePendingSlot(salonId, date, slot, staffId) {
  try {
    sessionStorage.setItem(PENDING_SLOT_KEY,
      JSON.stringify({ salonId, date, slot, staffId: staffId ?? null }));
  } catch { /* ignore */ }
}
function readPendingSlot(salonId) {
  try {
    const raw = sessionStorage.getItem(PENDING_SLOT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p?.salonId === salonId ? p : null;
  } catch { return null; }
}
function clearPendingSlot() {
  try { sessionStorage.removeItem(PENDING_SLOT_KEY); } catch { /* ignore */ }
}

// ─── barber avatar ────────────────────────────────────────────────────────────

function StaffAvatar({ staff, size = 34 }) {
  if (staff.photo_url) {
    return <img src={staff.photo_url} alt={staff.name}
      className="staff-avatar-img" style={{ width: size, height: size }} />;
  }
  const hue = staff.avatar_hue ?? 0;
  return (
    <span className="staff-avatar-dot"
      style={{
        width: size, height: size, fontSize: size * 0.42,
        background: `linear-gradient(135deg, hsl(${hue} 45% 30%), hsl(${(hue+40)%360} 55% 45%))`,
      }}>
      {String(staff.name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

// ─── confirmation screen ──────────────────────────────────────────────────────

function BookingConfirmed({ barberName, payMethod, onViewBookings }) {
  return (
    <div className="booking-confirmed">
      <span className="booking-confirmed-icon"><CheckCircle2 size={32} /></span>
      <h3>Booking confirmed!</h3>
      {barberName && (
        <p style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem', margin:0 }}>
          <User size={15} className="text-accent" /> Your barber: <strong>{barberName}</strong>
        </p>
      )}
      <p>Your appointment is <strong>pending</strong> salon confirmation.</p>
      {payMethod === 'upi' && (
        <p className="field-hint" style={{ marginTop: 0 }}>
          Payment is being verified by the salon.
        </p>
      )}
      <button type="button" className="btn btn-primary" onClick={onViewBookings}>
        <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
          <CalendarCheck size={15} /> View my bookings
        </span>
      </button>
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

export default function SlotPicker({
  business, service, workingHours, daysOff, staff = [],
  acceptsUpi = false,   // parent passes result of business_accepts_upi
}) {
  const { user, profile } = useAuth();
  const { demoMode, getDemoStaffBusy } = useDemo();
  const navigate = useNavigate();

  const dates = buildDateWindow(14);
  const [selDate, setSelDate]           = useState(dates[0]);
  const [selSlot, setSelSlot]           = useState(null);
  const [staffChoice, setStaffChoice]   = useState(null);

  const [slotRows, setSlotRows]         = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError]     = useState('');

  const [payMethod, setPayMethod]       = useState('pay_at_salon');
  const [booking, setBooking]           = useState(false);
  const [bookError, setBookError]       = useState('');
  const [confirmed, setConfirmed]       = useState(false);
  const [assignedName, setAssignedName] = useState(null);
  const [assignedMethod, setAssignedMethod] = useState('pay_at_salon');

  // UPI flow
  const [upiBookingId, setUpiBookingId] = useState(null);  // non-null = show payment screen
  const [upiVerifying, setUpiVerifying] = useState(false); // "I've paid" submitted

  const bookingRef = useRef(false);

  const eligibleStaff = useMemo(
    () => staff.filter(s => Array.isArray(s.service_ids) && s.service_ids.includes(service?.id)),
    [staff, service?.id],
  );

  // Restore pending selection after login.
  useEffect(() => {
    if (!business?.id) return;
    const p = readPendingSlot(business.id);
    if (p && dates.includes(p.date)) {
      setSelDate(p.date);
      setSelSlot(p.slot);
      setStaffChoice(p.staffId ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id]);

  useEffect(() => {
    setSelSlot(null); setConfirmed(false);
    setBookError('');
    setUpiBookingId(null); setUpiVerifying(false); setAssignedName(null);
  }, [service?.id]);

  useEffect(() => {
    if (staffChoice && !eligibleStaff.some(s => s.id === staffChoice)) setStaffChoice(null);
  }, [eligibleStaff, staffChoice]);

  useEffect(() => { setSelSlot(null); }, [selDate, staffChoice]);

  useEffect(() => {
    if (selSlot != null && business?.id) savePendingSlot(business.id, selDate, selSlot, staffChoice);
  }, [selSlot, selDate, staffChoice, business?.id]);

  // ── slots ──
  const loadSlots = useCallback(async () => {
    if (!business?.id || !service || !selDate) return;
    setLoadingSlots(true);
    setSlotsError('');
    try {
      if (demoMode && business.id.startsWith('demo-')) {
        setSlotRows(computeDemoSlots({ selDate, duration: service.duration_minutes,
          staffList: eligibleStaff,
          staffBusy: (id) => getDemoStaffBusy(id, selDate),
          chosenStaffId: staffChoice }));
        return;
      }
      const { data, error } = await supabase.rpc('get_free_slots', {
        p_business_id: business.id, p_service_id: service.id,
        p_date: selDate, p_staff_id: staffChoice,
      });
      if (error) throw error;
      setSlotRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setSlotsError(err.message || 'Could not load availability.');
      setSlotRows([]);
    } finally {
      setLoadingSlots(false);
    }
  }, [business?.id, service?.id, service?.duration_minutes, selDate, staffChoice,
      demoMode, eligibleStaff, getDemoStaffBusy]);

  useEffect(() => { loadSlots(); }, [loadSlots]);

  const freeMinutes = slotRows.filter(r => r.free_count > 0);
  const busyMinutes = slotRows.filter(r => r.free_count === 0);
  const groupedFree = groupByPeriod(freeMinutes.map(r => r.slot_minute));
  const groupedBusy = groupByPeriod(busyMinutes.map(r => r.slot_minute));
  const freeByMinute = useMemo(() => {
    const m = new Map();
    slotRows.forEach(r => { if (r.free_count > 0) m.set(r.slot_minute, r.free_count); });
    return m;
  }, [slotRows]);

  const isClosedDay = (() => {
    if (!selDate) return false;
    if (daysOff?.some(d => d.date === selDate)) return true;
    return !workingHours?.find(h => h.weekday === isoWeekday(selDate));
  })();

  const summary = selSlot != null && service ? {
    date:    fmtDate(selDate),
    time:    minToLabel(selSlot),
    end:     minToLabel(selSlot + service.duration_minutes),
    price:   Number(service.price).toFixed(2),
    startAt: buildISTTimestamp(selDate, selSlot),
  } : null;

  const chosenStaffName = staffChoice ? eligibleStaff.find(s => s.id === staffChoice)?.name : null;

  // ── demo slot engine ──
  function computeDemoSlots({ selDate: date, duration, staffList, staffBusy, chosenStaffId }) {
    const off = daysOff;
    if (off?.some(d => d.date === date)) return [];
    const row = workingHours?.find(h => h.weekday === isoWeekday(date));
    if (!row) return [];
    const open  = timeToMin(String(row.open_time).slice(0, 5));
    const close = timeToMin(String(row.close_time).slice(0, 5));
    const latest = close - duration;
    const rows = [];
    const pool = chosenStaffId ? staffList.filter(s => s.id === chosenStaffId) : staffList;
    for (let t = Math.ceil(open / STEP) * STEP; t <= latest; t += STEP) {
      const sTs = new Date(buildISTTimestamp(date, t)).getTime();
      const eTs = sTs + duration * 60_000;
      let freeCount = 0;
      pool.forEach(s => {
        const ranges = staffBusy(s.id) || [];
        const clash = ranges.some(({ slot_start, slot_end }) =>
          sTs < new Date(slot_end).getTime() && eTs > new Date(slot_start).getTime());
        if (!clash) freeCount++;
      });
      rows.push({ slot_minute: t, free_count: freeCount });
    }
    if (date === dates[0]) { const nowMin = nowISTMinutes(); return rows.filter(r => r.slot_minute > nowMin); }
    return rows;
  }

  // ── confirm booking ──
  const handleConfirm = async () => {
    if (bookingRef.current || !summary) return;

    if (demoMode) {
      bookingRef.current = true;
      setBooking(true);
      setTimeout(() => {
        const counts = eligibleStaff.map(s => ({ s, n: (getDemoStaffBusy(s.id, selDate) || []).length }));
        const pick = staffChoice
          ? eligibleStaff.find(s => s.id === staffChoice)
          : (counts.sort((a, b) => a.n - b.n)[0]?.s);
        setAssignedName(pick?.name || null);
        setAssignedMethod(payMethod);
        if (payMethod === 'upi') {
          setUpiBookingId('demo-booking');
        } else {
          setSelSlot(null);
          setConfirmed(true);
        }
        setBooking(false);
        bookingRef.current = false;
      }, 900);
      return;
    }

    bookingRef.current = true;
    setBooking(true);
    setBookError('');
    try {
      const { data, error } = await supabase.rpc('create_booking', {
        p_business_id:    business.id,
        p_service_id:     service.id,
        p_start_at:       summary.startAt,
        p_payment_method: payMethod,
        p_staff_id:       staffChoice,
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      const bookingId = row?.id ?? row;
      setAssignedName(row?.staff_name ?? chosenStaffName ?? null);
      setAssignedMethod(payMethod);
      clearPendingSlot();

      if (payMethod === 'upi') {
        setUpiBookingId(bookingId);
      } else {
        setSelSlot(null);
        setConfirmed(true);
        await loadSlots();
      }
    } catch (err) {
      const msg = err.message || 'Could not create booking.';
      setBookError(msg);
      if (msg.toLowerCase().includes('taken')) { setSelSlot(null); await loadSlots(); }
    } finally {
      setBooking(false);
      bookingRef.current = false;
    }
  };

  // ── render helpers ──
  const renderGroup = (title, Icon, avail, busy) => {
    if (!avail.length && !busy.length) return null;
    return (
      <div className="slot-period-group">
        <div className="slot-period-header">
          <Icon size={14} /><span>{title}</span>
          <span className="slot-period-count">{avail.length} available</span>
        </div>
        <div className="slot-grid">
          {busy.map(t => (
            <button key={`b${t}`} type="button" className="slot-btn busy" disabled title="Already booked">
              {minToLabel(t)}
            </button>
          ))}
          {avail.map(t => (
            <button key={t} type="button"
              className={`slot-btn${selSlot === t ? ' selected' : ''}`}
              title={staffChoice ? undefined : `${freeByMinute.get(t)} barber(s) free`}
              onClick={() => { setSelSlot(selSlot === t ? null : t); setBookError(''); }}>
              {minToLabel(t)}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const isOwner = profile?.role === 'owner';

  const renderPaymentChoice = () => (
    <div className="pay-choice">
      <label className={`pay-option${payMethod === 'pay_at_salon' ? ' selected' : ''}`}>
        <input type="radio" name="paymethod" value="pay_at_salon"
          checked={payMethod === 'pay_at_salon'}
          onChange={() => setPayMethod('pay_at_salon')} />
        <Banknote size={15} />
        <span>Pay at salon</span>
      </label>
      <label className={`pay-option${payMethod === 'upi' ? ' selected' : ''}${!acceptsUpi && !demoMode ? ' disabled' : ''}`}
        title={!acceptsUpi && !demoMode ? "This salon doesn't accept online payment yet" : undefined}>
        <input type="radio" name="paymethod" value="upi"
          checked={payMethod === 'upi'}
          disabled={!acceptsUpi && !demoMode}
          onChange={() => setPayMethod('upi')} />
        <QrCode size={15} />
        <span>Pay online (UPI)</span>
        {!acceptsUpi && !demoMode && (
          <span className="pay-tag" style={{ background:'var(--bg-elev)', color:'var(--text-dim)' }}>
            Not available
          </span>
        )}
      </label>
    </div>
  );

  const renderActions = () => {
    if (demoMode) {
      return (
        <div className="login-nudge">
          <Wallet size={18} className="text-accent" style={{ flex: 'none' }} />
          <p style={{ margin: 0 }}>This is a demo. Sign up to book for real.</p>
          <Link to="/signup" className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}>Sign up</Link>
        </div>
      );
    }
    if (!user) {
      return (
        <div className="login-nudge">
          <LogIn size={18} className="text-accent" style={{ flex: 'none' }} />
          <div>
            <p style={{ color:'var(--text)', fontWeight:600, marginBottom:'0.25rem' }}>Log in to book</p>
            <p>Your selected barber and slot are kept after you log in.</p>
          </div>
          <Link to="/login" className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}>Log in</Link>
        </div>
      );
    }
    if (isOwner) {
      return (
        <button type="button" className="btn btn-primary btn-block" disabled>
          <span>Owners cannot make bookings</span>
        </button>
      );
    }
    return (
      <>
        {renderPaymentChoice()}
        {bookError && (
          <div className="alert-error" style={{ marginBottom: '0.75rem' }}>
            <AlertCircle size={15} /> {bookError}
          </div>
        )}
        <button type="button" className="btn btn-primary btn-block"
          disabled={booking} onClick={handleConfirm}>
          <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
            {booking ? 'Booking…'
              : payMethod === 'upi' ? 'Pay online & book'
              : 'Confirm booking'}
            {!booking && <ArrowRight size={15} />}
          </span>
        </button>
      </>
    );
  };

  // ─── screens ───────────────────────────────────────────────────────────────

  // UPI payment screen (booking already created)
  if (upiBookingId && !upiVerifying) {
    return (
      <div className="slot-picker">
        <UpiPaymentScreen
          bookingId={upiBookingId}
          isDemo={demoMode}
          demoService={service}
          onVerifying={() => { setUpiVerifying(true); setConfirmed(false); }}
          onChooseAnother={() => {
            setUpiBookingId(null); setSelSlot(null); loadSlots();
          }}
        />
      </div>
    );
  }

  // UPI verifying or pay-at-salon confirmed
  if (confirmed || upiVerifying) {
    return (
      <div className="slot-picker">
        <BookingConfirmed
          barberName={assignedName}
          payMethod={assignedMethod}
          onViewBookings={() => navigate('/customer/dashboard')}
        />
      </div>
    );
  }

  return (
    <div className="slot-picker">
      <div className="slot-picker-heading">
        <CalendarDays size={18} className="text-accent" />
        <h3 style={{ marginBottom: 0 }}>
          {service ? `Book · ${service.name}` : 'Select a service first'}
        </h3>
      </div>

      {!service && (
        <p className="field-hint">Choose a service above, then pick your barber, date and time.</p>
      )}

      {service && (
        <>
          {/* Barber choice */}
          <div className="barber-choice">
            <p className="barber-choice-label">
              <Users size={14} className="text-accent" /> Choose your barber
            </p>
            <div className="barber-strip" role="listbox" aria-label="Choose your barber">
              <button type="button"
                className={`barber-card${staffChoice == null ? ' selected' : ''}`}
                onClick={() => setStaffChoice(null)}>
                <span className="barber-any-icon"><Users size={16} /></span>
                <span className="barber-name">Any available</span>
                <span className="barber-sub">We pick the first free barber</span>
              </button>
              {eligibleStaff.map(st => (
                <button key={st.id} type="button"
                  className={`barber-card${staffChoice === st.id ? ' selected' : ''}`}
                  onClick={() => setStaffChoice(st.id)}>
                  <StaffAvatar staff={st} />
                  <span className="barber-name">{st.name}</span>
                  <span className="barber-sub">{st.speciality || 'Barber'}</span>
                  {st.rating?.total_reviews > 0 && (
                    <span className="barber-rating">★ {st.rating.average_rating} ({st.rating.total_reviews})</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Date strip */}
          <div className="slot-date-strip" role="listbox" aria-label="Select date">
            {dates.map(d => {
              const { dayName, dayNum, monName } = splitDate(d);
              return (
                <button key={d} type="button"
                  className={`slot-date-btn${selDate === d ? ' active' : ''}`}
                  onClick={() => setSelDate(d)}>
                  <span className="slot-date-day">{dayName}</span>
                  <span className="slot-date-num">{dayNum}</span>
                  <span className="slot-date-mon">{monName}</span>
                </button>
              );
            })}
          </div>

          {isClosedDay && (
            <div className="alert-info" style={{ marginBottom: 0 }}>
              <CalendarDays size={15} />
              {daysOff?.some(d => d.date === selDate)
                ? 'This salon is closed on this date.'
                : 'This salon is closed on this day of the week.'}
            </div>
          )}

          {!isClosedDay && loadingSlots && (
            <p className="field-hint" style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
              <span className="loading-dot" style={{ width:8, height:8 }} />
              Checking availability…
            </p>
          )}

          {!isClosedDay && !loadingSlots && slotsError && (
            <div className="alert-error">
              <AlertCircle size={15} /> {slotsError}
              <button type="button" className="btn btn-ghost btn-sm"
                style={{ marginLeft:'auto' }} onClick={loadSlots}>
                <RefreshCw size={13} /> Retry
              </button>
            </div>
          )}

          {!isClosedDay && !loadingSlots && !slotsError && (
            <div className="slot-periods">
              {renderGroup('Morning',   Sun,    groupedFree.morning,   groupedBusy.morning)}
              {renderGroup('Afternoon', Sunset, groupedFree.afternoon, groupedBusy.afternoon)}
              {renderGroup('Evening',   Moon,   groupedFree.evening,   groupedBusy.evening)}
              {freeMinutes.length === 0 && busyMinutes.length === 0 && (
                <div className="empty-state" style={{ padding:'1.6rem 1rem' }}>
                  <Clock size={22} />
                  <h3 style={{ fontSize:'0.95rem' }}>No slots available</h3>
                  <p style={{ fontSize:'0.84rem' }}>All times are taken or in the past. Try another date or barber.</p>
                </div>
              )}
            </div>
          )}

          {summary && (
            <div className="booking-summary">
              {[
                ['Salon',   business.name],
                ['Service', service.name],
                ['Barber',  staffChoice ? (chosenStaffName || 'Your barber') : 'Any available'],
                ['Date',    summary.date],
                ['Time',    `${summary.time} – ${summary.end}`],
                ['Price',   `₹${summary.price}`],
              ].map(([label, value]) => (
                <div key={label} className="booking-summary-row">
                  <span className="booking-summary-label">{label}</span>
                  <span className="booking-summary-value">{value}</span>
                </div>
              ))}
              <div className="booking-summary-actions">
                {renderActions()}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
