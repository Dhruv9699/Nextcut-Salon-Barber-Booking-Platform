import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  MapPin,
  Phone,
  ExternalLink,
  Scissors,
  Clock,
  ChevronLeft,
  Store,
  AlertCircle,
  Star,
  CalendarDays,
  Info,
  Users,
  ChevronDown,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { createMap, googleMapsUrl } from '../lib/map';
import { useDemo } from '../contexts/DemoContext';
import { WEEKDAY_LABELS } from '../lib/weekdays';
import SlotPicker from '../components/SlotPicker';
import ReviewSection from '../components/ReviewSection';
import FadeIn from '../components/FadeIn';


function timeLabel(hhmm) {
  const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

async function fetchSalon(id) {
  const [bizRes, svcRes, whRes, toRes] = await Promise.all([
    supabase.from('businesses').select('id,name,description,address,city,phone,map_link,photo_url,latitude,longitude').eq('id', id).single(),
    supabase.from('services').select('id,name,duration_minutes,price,is_active').eq('business_id', id).eq('is_active', true).order('price', { ascending: true }),
    supabase.from('working_hours').select('weekday,open_time,close_time').eq('business_id', id).order('weekday', { ascending: true }),
    supabase.from('time_off').select('id,date').eq('business_id', id).gte('date', new Date().toISOString().slice(0, 10)).order('date', { ascending: true }),
  ]);

  if (bizRes.error) throw bizRes.error;
  if (svcRes.error) throw svcRes.error;
  if (whRes.error) throw whRes.error;
  if (toRes.error) throw toRes.error;

  return {
    business: bizRes.data,
    services: svcRes.data ?? [],
    workingHours: whRes.data ?? [],
    daysOff: toRes.data ?? [],
  };
}

// Tolerant stat-row mapper: SQL functions across environments name these
// columns average_rating/avg_rating and total_reviews/review_count/count.
function pickStat(r) {
  return {
    average_rating: Number(r?.average_rating ?? r?.avg_rating ?? 0) || 0,
    total_reviews:  Number(r?.total_reviews ?? r?.review_count ?? r?.count ?? 0) || 0,
  };
}

// Get current weekday (0-6) in IST
function getCurrentWeekday() {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return now.getDay();
}

// Star rating display
function StarRating({ rating, size = 16 }) {
  return (
    <div style={{ display: 'inline-flex', gap: '2px' }}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          fill={rating >= star ? 'var(--accent)' : 'none'}
          stroke={rating >= star ? 'var(--accent)' : 'var(--text-dim)'}
        />
      ))}
    </div>
  );
}

// Barber avatar: photo when present, otherwise a deterministic initial badge.
function StaffAvatarBlock({ staff, index = 0, size = 44 }) {
  if (staff.photo_url) {
    return (
      <img src={staff.photo_url} alt={staff.name} className="staff-avatar-img"
        style={{ width: size, height: size }} />
    );
  }
  const hue = staff.avatar_hue ?? (index * 137) % 360;
  return (
    <span className="staff-avatar-dot"
      style={{
        width: size, height: size,
        background: `linear-gradient(135deg, hsl(${hue} 45% 30%), hsl(${(hue + 40) % 360} 55% 45%))`,
        fontSize: size * 0.4,
      }}>
      {String(staff.name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

// A barber card in the "Our team" section, with expandable barber reviews.
function StaffCard({ staff, index, isDemo, loadReviews }) {
  const [open, setOpen] = useState(false);
  const [reviews, setReviews] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && reviews == null) {
      setLoading(true);
      setError('');
      try {
        setReviews(await loadReviews(staff.id));
      } catch (err) {
        setError(err.message || 'Could not load barber reviews.');
      } finally {
        setLoading(false);
      }
    }
  };

  const rating = staff.rating ?? { average_rating: 0, total_reviews: 0 };

  return (
    <div className="team-card">
      <StaffAvatarBlock staff={staff} index={index} />
      <div className="team-card-body">
        <p className="team-card-name">
          {staff.name}
          {staff.__isDemo && <span className="demo-badge">Sample</span>}
        </p>
        {staff.speciality && <p className="team-card-role">{staff.speciality}</p>}
        {staff.bio && <p className="team-card-bio">{staff.bio}</p>}
        <div className="team-card-footer">
          {rating.total_reviews > 0 ? (
            <span className="team-card-rating">
              <Star size={12} fill="var(--accent)" stroke="var(--accent)" />
              {rating.average_rating} ({rating.total_reviews})
            </span>
          ) : (
            <span className="team-card-rating muted">No barber reviews yet</span>
          )}
          {rating.total_reviews > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={toggle}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                {open ? 'Hide reviews' : 'Reviews'}
                <ChevronDown size={13} style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
              </span>
            </button>
          )}
        </div>
        {open && (
          <div className="team-reviews">
            {loading && <p className="field-hint">Loading barber reviews…</p>}
            {error && <div className="alert-error"><AlertCircle size={14} /> {error}</div>}
            {!loading && !error && (reviews ?? []).map(r => (
              <div key={r.id} className="review-card">
                <div className="review-card-header">
                  <div>
                    <span className="review-customer-name">{r.customer_first_name}</span>
                    {r.is_sample && <span className="review-sample-tag">Sample</span>}
                  </div>
                  <div className="review-meta">
                    <StarRating rating={r.rating} size={13} />
                  </div>
                </div>
                {r.comment && <p className="review-comment">{r.comment}</p>}
              </div>
            ))}
            {!loading && !error && (reviews ?? []).length === 0 && (
              <p className="field-hint">No reviews yet for this barber.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SalonPage() {
  const { id } = useParams();
  const location = useLocation();
  const { demoMode, getDemoSalon, getDemoReviewStats, getDemoStaff,
          getDemoStaffStatsMap, getDemoStaffReviews } = useDemo();

  // Hash targets arriving from My Bookings (#review-salon / #review-barber-<id>)
  const reviewHash = location.hash || '';
  const autoOpenShop = reviewHash === '#review-salon';
  const autoOpenStaffId = reviewHash.startsWith('#review-barber-')
    ? reviewHash.slice('#review-barber-'.length)
    : null;
  const reduce = useReducedMotion();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selService, setSelService] = useState(null);
  const [reviewStats, setReviewStats] = useState({ average_rating: 0, total_reviews: 0 });
  const [staff, setStaff] = useState([]);
  const [acceptsUpi, setAcceptsUpi] = useState(false);
  const [statsError, setStatsError] = useState(''); // real RPC errors, never silent zeros

  // Barber rating refresh: called after a barber review is submitted so the
  // chips update without a page refresh.
  const refreshStaffStats = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('get_all_review_stats', {
        p_business_id: id,
      });
      if (error) throw error;
      const map = {};
      (data ?? []).forEach(r => {
        const sid = r.staff_id ?? r.id;
        if (sid) map[sid] = pickStat(r);
      });
      setStaff(prev => prev.map(st => ({
        ...st,
        rating: map[st.id] ?? { average_rating: 0, total_reviews: 0 },
      })));
    } catch (err) {
      setStatsError(err.message || 'Could not refresh barber ratings.');
    }
  }, [id]);

  // Embedded read-only map for the owner-set coordinates (demo salons included).
  const salonMapElRef = useRef(null);
  useEffect(() => {
    const el = salonMapElRef.current;
    const biz = data?.business;
    if (!el || !biz || biz.latitude == null || biz.longitude == null) return undefined;
    const loc = createMap(el, {
      lat: Number(biz.latitude),
      lng: Number(biz.longitude),
      draggable: false,
      interactive: true,
    });
    return () => { loc.map.remove(); };
  }, [data?.business?.latitude, data?.business?.longitude, loading]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setSelService(null);

    if (demoMode && id.startsWith('demo-')) {
      const demoData = getDemoSalon(id);
      if (demoData) {
        setData(demoData);
        if (demoData.services.length > 0) setSelService(demoData.services[0]);
        setReviewStats(getDemoReviewStats(id));
        const demoStats = getDemoStaffStatsMap(id);
        setStaff(getDemoStaff(id).map(st => ({
          ...st,
          rating: demoStats[st.id] ?? { average_rating: 0, total_reviews: 0 },
        })));
        setLoading(false);
      } else {
        setError('Demo salon not found.');
        setLoading(false);
      }
      return () => { cancelled = true; };
    }

    fetchSalon(id)
      .then(async d => {
        if (!cancelled) {
          setData(d);
          if (d.services.length > 0) setSelService(d.services[0]);
          try {
            setStatsError('');
            const [staffRes, staffStatsRes, statsRes, upiRes] = await Promise.all([
              supabase.rpc('get_staff_for_business', { p_business_id: id }),
              supabase.rpc('get_all_review_stats', { p_business_id: id }),
              supabase.rpc('get_review_stats', { p_business_id: id }),
              supabase.rpc('business_accepts_upi', { p_business_id: id }),
            ]);
            if (staffRes.error) throw staffRes.error;
            if (staffStatsRes.error) throw staffStatsRes.error;
            if (statsRes.error) throw statsRes.error;
            if (!cancelled) {
              if (upiRes.data === true) setAcceptsUpi(true);
              if (statsRes.data) {
                const s = Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data;
                setReviewStats(pickStat(s));
              }
              const statsMap = {};
              (staffStatsRes.data ?? []).forEach(r => {
                const sid = r.staff_id ?? r.id;
                if (sid) statsMap[sid] = pickStat(r);
              });
              setStaff((staffRes.data ?? []).map(st => ({
                id: st.id,
                name: st.name,
                speciality: st.speciality,
                bio: st.bio,
                photo_url: st.photo_url,
                service_ids: st.service_ids ?? [],
                rating: statsMap[st.id] ?? { average_rating: 0, total_reviews: 0 },
              })));
            }
          } catch (err) {
            // Surface the real message instead of quietly showing 0.0.
            if (!cancelled) setStatsError(err.message || 'Could not load ratings.');
          }
        }
      })
      .catch(err => { if (!cancelled) setError(err.message || 'Could not load this salon.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [id, demoMode, getDemoSalon, getDemoReviewStats, getDemoStaff, getDemoStaffStatsMap]);

  if (loading) {
    return (
      <div className="loading-screen">
        <span className="loading-dot" aria-label="Loading salon" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="salon-detail-wrap">
        <div className="container">
          <div className="alert-error">
            <AlertCircle size={16} />
            {error}
          </div>
          <Link to="/salons" className="btn btn-ghost btn-sm mt-2">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <ChevronLeft size={15} />
              Back to salons
            </span>
          </Link>
        </div>
      </div>
    );
  }

  if (!data?.business) {
    return (
      <div className="salon-detail-wrap">
        <div className="container">
          <div className="empty-state">
            <Store size={28} />
            <h3>Salon not found</h3>
            <p>This listing may have been removed.</p>
            <Link to="/salons" className="btn btn-ghost btn-sm mt-2">
              <span>Browse salons</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { business, services, workingHours, daysOff, reviews } = data;
  const currentWeekday = getCurrentWeekday();
  const isDemo = business.__isDemo;

  const heroAnim = reduce ? {} : {
    initial: { opacity: 0, y: 20 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
  };

  return (
    <div className="salon-detail-wrap">
      <div className="container">
        {/* Back link */}
        <Link to="/salons" className="btn btn-ghost btn-sm" style={{ marginBottom: '1.6rem', display: 'inline-flex' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <ChevronLeft size={15} />
            All salons
          </span>
        </Link>

        {/* Hero section: Photo + Map side by side */}
        <div className="salon-hero-section">
          {/* Photo */}
          <div className="salon-hero-photo">
            {business.photo_url ? (
              <motion.img
                src={business.photo_url}
                alt={business.name}
                initial={reduce ? false : { opacity: 0, scale: 1.03 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />
            ) : (
              <div className="salon-hero-placeholder">
                <Scissors size={36} />
              </div>
            )}
            {isDemo && <span className="demo-badge demo-badge-large">Demo</span>}
          </div>

          {/* Location map */}
          <div className="salon-hero-map">
            {business.latitude != null && business.longitude != null ? (
              <div className="salon-map-embed">
                <div ref={salonMapElRef} className="salon-map-embed-canvas" aria-label="Salon location map" />
                <div className="salon-map-footer">
                  <p className="salon-map-note">
                    <MapPin size={12} /> Location set by the owner
                  </p>
                  <a
                    href={googleMapsUrl(Number(business.latitude), Number(business.longitude))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    <ExternalLink size={14} /> Open in Maps
                  </a>
                </div>
                <p className="salon-map-attribution">© OpenStreetMap contributors</p>
              </div>
            ) : business.map_link ? (
              <a
                href={business.map_link}
                target="_blank"
                rel="noopener noreferrer"
                className="salon-map-link"
              >
                <div className="salon-map-placeholder">
                  <MapPin size={32} />
                  <span>View on Maps</span>
                  <p className="salon-map-area">{business.city}</p>
                </div>
                <ExternalLink size={16} className="salon-map-external" />
              </a>
            ) : (
              <div className="salon-map-placeholder">
                <MapPin size={32} />
                <span>{business.address ? `${business.address}, ${business.city}` : business.city}</span>
              </div>
            )}
          </div>
        </div>

        {/* Salon info */}
        <motion.div {...heroAnim} className="salon-info-section">
          <div className="salon-info-header">
            <h1>{business.name}</h1>
            {reviewStats.total_reviews > 0 && (
              <div className="salon-rating">
                <Star size={18} fill="var(--accent)" stroke="var(--accent)" />
                <span className="salon-rating-num">{reviewStats.average_rating}</span>
                <span className="salon-rating-count">({reviewStats.total_reviews})</span>
              </div>
            )}
          </div>
          
          <div className="salon-info-details">
            <div className="salon-info-row">
              <MapPin size={16} />
              <span>{business.address}, {business.city}</span>
            </div>
            {business.phone && (
              <div className="salon-info-row">
                <Phone size={16} />
                <span>{business.phone}</span>
              </div>
            )}
          </div>

          {business.map_link && (
            <a
              href={business.map_link}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost btn-sm"
            >
              <ExternalLink size={15} />
              Open in Maps
            </a>
          )}
        </motion.div>

        {/* Rating load errors are shown, never silently zeroed */}
        {statsError && (
          <div className="alert-error" style={{ marginBottom: '1.5rem' }}>
            <AlertCircle size={16} /> {statsError}
          </div>
        )}

        {/* Services section */}
        <FadeIn>
          <section className="salon-section">
            <h3>Services</h3>
            {services.length === 0 ? (
              <p className="field-hint">No active services listed yet.</p>
            ) : (
              <div className="services-grid">
                {services.map(svc => (
                  <button
                    key={svc.id}
                    type="button"
                    className={`service-card ${selService?.id === svc.id ? 'selected' : ''}`}
                    onClick={() => setSelService(svc)}
                  >
                    <div className="service-card-info">
                      <span className="service-card-name">{svc.name}</span>
                      <span className="service-card-duration">
                        <Clock size={12} />
                        {svc.duration_minutes} min
                      </span>
                    </div>
                    <span className="service-card-price">₹{Number(svc.price).toFixed(0)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </FadeIn>

        {/* Booking section */}
        <FadeIn delay={0.05}>
          <section className="salon-section">
            <h3>
              <CalendarDays size={20} className="text-accent" />
              Book an appointment
            </h3>
            <SlotPicker
              business={business}
              service={selService}
              workingHours={workingHours}
              daysOff={daysOff}
              staff={staff}
              acceptsUpi={acceptsUpi}
            />
          </section>
        </FadeIn>

        {/* About section */}
        {business.description && (
          <FadeIn delay={0.08}>
            <section className="salon-section">
              <h3>About</h3>
              <p className="salon-description">{business.description}</p>
            </section>
          </FadeIn>
        )}

        {/* Hours section */}
        <FadeIn delay={0.1}>
          <section className="salon-section">
            <h3>Weekly hours</h3>
            {workingHours.length === 0 ? (
              <p className="field-hint">No working hours listed yet.</p>
            ) : (
              <div className="hours-grid">
                {WEEKDAY_LABELS.map((dayName, wd) => {
                  const wh = workingHours.find(h => h.weekday === wd);
                  const isToday = wd === currentWeekday;
                  return (
                    <div key={wd} className={`hours-row ${isToday ? 'today' : ''}`}>
                      <span className="hours-day">
                        {dayName}
                        {isToday && <span className="today-badge">Today</span>}
                      </span>
                      {wh ? (
                        <span className="hours-time">
                          {timeLabel(wh.open_time)} – {timeLabel(wh.close_time)}
                        </span>
                      ) : (
                        <span className="hours-closed">Closed</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </FadeIn>

        {/* Our team section */}
        {staff.length > 0 && (
          <FadeIn delay={0.11}>
            <section className="salon-section">
              <h3>
                <Users size={20} className="text-accent" />
                Our team
              </h3>
              <div className="team-grid">
                {staff.map((st, i) => (
                  <StaffCard
                    key={st.id}
                    staff={st}
                    index={i}
                    isDemo={isDemo}
                    loadReviews={async (staffId) => {
                      if (isDemo) return getDemoStaffReviews(staffId);
                      const { data, error: err } = await supabase.rpc('get_staff_reviews', {
                        p_staff_id: staffId,
                      });
                      if (err) throw err;
                      return data ?? [];
                    }}
                  />
                ))}
              </div>
            </section>
          </FadeIn>
        )}

        {/* Reviews section */}
        <FadeIn delay={0.12}>
          <section className="salon-section">
            <ReviewSection
              businessId={business.id}
              isDemo={isDemo}
              onStatsChange={setReviewStats}
              onBarberStatsChange={refreshStaffStats}
              autoOpenShop={autoOpenShop}
              autoOpenStaffId={autoOpenStaffId}
              onOpenHandled={() => {
                if (window.location.hash) {
                  window.history.replaceState(null, '',
                    window.location.pathname + window.location.search);
                }
              }}
            />
          </section>
        </FadeIn>
      </div>
    </div>
  );
}
