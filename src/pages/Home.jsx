import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  CalendarDays,
  MousePointerClick,
  CheckCircle2,
  Search,
  Clock,
  MapPin,
  Store,
  Scissors,
  CalendarCheck,
  Bell,
  BarChart3,
  ShieldCheck,
  Sparkles,
  LayoutDashboard,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import FadeIn from '../components/FadeIn';
import ServicesStrip from '../components/ServicesStrip';
import BookingPreview from '../components/BookingPreview';
import Footer from '../components/Footer';

const ROTATING_WORDS = ['haircut.', 'shave.', 'style.'];

const STEPS = [
  {
    Icon: Search,
    num: '01',
    title: 'Find a salon',
    text: 'Browse nearby salons and barber shops, see their services, prices and open hours.',
  },
  {
    Icon: MousePointerClick,
    num: '02',
    title: 'Pick your slot',
    text: 'Choose a service and a time that works for you. Availability updates in real time.',
  },
  {
    Icon: CheckCircle2,
    num: '03',
    title: 'Show up sharp',
    text: 'Get instant confirmation and manage everything from your personal dashboard.',
  },
];

const OWNER_FEATURES = [
  {
    Icon: Store,
    title: 'Your business profile',
    text: 'Set up your salon in minutes with services, pricing, photos and location.',
  },
  {
    Icon: CalendarCheck,
    title: 'Smart scheduling',
    text: 'Working hours, time off and double-booking protection built right in.',
  },
  {
    Icon: Bell,
    title: 'Booking requests',
    text: 'Review, confirm or decline incoming appointments from one clean dashboard.',
  },
  {
    Icon: BarChart3,
    title: 'Business insights',
    text: 'See upcoming bookings and completed appointments at a glance.',
  },
  {
    Icon: ShieldCheck,
    title: 'Secure by default',
    text: 'Row-level security keeps your business data yours. Only you can edit it.',
  },
  {
    Icon: Sparkles,
    title: 'Zero commission launch',
    text: 'List your salon during our launch window and keep every rupee you earn.',
  },
];

const DEMO_SALONS = [
  {
    name: 'Fades & Blades',
    city: 'Downtown',
    hours: '9:00 AM – 8:00 PM',
    tag: 'Barber Shop',
    img: 'linear-gradient(135deg, #1A0F08 0%, #3B1D0B 55%, #F97316 220%)',
  },
  {
    name: 'The Sharp Studio',
    city: 'Riverside',
    hours: '10:00 AM – 9:00 PM',
    tag: 'Salon',
    img: 'linear-gradient(135deg, #0B0B0B 0%, #241305 60%, #EA580C 240%)',
  },
  {
    name: 'Blunt & Co.',
    city: 'Old Town',
    hours: '9:30 AM – 7:30 PM',
    tag: 'Barber Shop',
    img: 'linear-gradient(135deg, #120A05 0%, #2A1608 50%, #F97316 200%)',
  },
];

function RotatingWord() {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return undefined;
    const id = setInterval(() => {
      setIndex(i => (i + 1) % ROTATING_WORDS.length);
    }, 2400);
    return () => clearInterval(id);
  }, [reduce]);

  if (reduce) {
    return <span className="rotating-word">{ROTATING_WORDS[0]}</span>;
  }

  return (
    <span className="rotating-word">
      <AnimatePresence mode="wait">
        <motion.span
          key={ROTATING_WORDS[index]}
          initial={{ opacity: 0, y: 22, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -22, filter: 'blur(6px)' }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'inline-block' }}
        >
          {ROTATING_WORDS[index]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export default function Home() {
  const { user, profile, loading } = useAuth();
  const { enableDemo } = useDemo();
  const navigate = useNavigate();
  const reduce = useReducedMotion();

  const heroLeft = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 30 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
      };

  // Don't show role-specific content until auth is done loading
  const isOwner = !loading && user && profile?.role === 'owner';
  const isCustomer = !loading && user && profile?.role === 'customer';
  const isLoggedOut = !loading && !user;

  const handleOwnerCTA = () => {
    if (isOwner) {
      navigate('/owner/dashboard');
    } else {
      navigate('/signup');
    }
  };

  return (
    <div>
      {/* ============ HERO ============ */}
      <section className="hero">
        <div className="container hero-grid">
          <motion.div {...heroLeft}>
            <p className="eyebrow">Salon &amp; barber booking</p>
            <h1>
              Book your next <RotatingWord />
            </h1>
            <p className="hero-sub">
              Nextcut connects you with local salons and barber shops. Real
              availability, instant confirmation, and none of the phone calls.
            </p>

            <div className="hero-cta">
              {/* Primary CTA - changes based on role */}
              {loading ? (
                // Show nothing while loading to prevent flash
                <div style={{ height: '48px' }} />
              ) : isLoggedOut ? (
                <Link to="/salons" className="btn btn-primary btn-lg">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    Book now
                    <ArrowRight size={17} />
                  </span>
                </Link>
              ) : isCustomer ? (
                <Link to="/salons" className="btn btn-primary btn-lg">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    Browse salons
                    <ArrowRight size={17} />
                  </span>
                </Link>
              ) : isOwner ? (
                <Link to="/owner/dashboard" className="btn btn-primary btn-lg">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <LayoutDashboard size={17} />
                    Go to dashboard
                  </span>
                </Link>
              ) : null}

              {/* Secondary CTA */}
              {loading ? null : isLoggedOut ? (
                <>
                  <button
                    onClick={handleOwnerCTA}
                    className="btn btn-ghost btn-lg"
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Store size={16} />
                      List your salon
                    </span>
                  </button>
                  <Link
                    to="/salons"
                    onClick={(e) => {
                      e.preventDefault();
                      enableDemo();
                      window.location.href = '/salons';
                    }}
                    className="btn btn-ghost btn-lg"
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Sparkles size={16} />
                      Explore demo
                    </span>
                  </Link>
                </>
              ) : null}
            </div>

            <p className="hero-note">
              <CalendarDays size={15} className="text-accent" />
              Free to join · Launching with real salons soon
            </p>
          </motion.div>

          <BookingPreview />
        </div>
      </section>

      {/* ============ SERVICES STRIP ============ */}
      <div id="services">
        <ServicesStrip />
      </div>

      {/* ============ HOW IT WORKS ============ */}
      <section className="section" id="how-it-works">
        <div className="container">
          <FadeIn className="section-head">
            <p className="eyebrow">How it works</p>
            <h2>Three steps to a fresh look</h2>
            <p>No calls, no waiting rooms, no awkward back-and-forth. Just pick, book and show up.</p>
          </FadeIn>

          <div className="steps-grid">
            {STEPS.map(({ Icon, num, title, text }, i) => (
              <FadeIn key={title} delay={i * 0.12}>
                <div className="card card-hover" style={{ height: '100%' }}>
                  <p className="step-num">STEP {num}</p>
                  <span className="icon-badge">
                    <Icon size={20} />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ============ SALON CARDS (DEMO) ============ */}
      <section className="section" id="salons">
        <div className="container">
          <FadeIn className="section-head">
            <p className="eyebrow">Explore salons</p>
            <h2>Spotlight salons coming to Nextcut</h2>
            <p>
              These are demo listings to preview the experience. Real salons go
              live as owners join the platform.
            </p>
          </FadeIn>

          <div className="salon-grid">
            {DEMO_SALONS.map((salon, i) => (
              <FadeIn key={salon.name} delay={i * 0.1}>
                <div className="card card-hover" style={{ height: '100%' }}>
                  <div className="salon-img" style={{ background: salon.img }}>
                    <span className="demo-tag">Demo</span>
                  </div>
                  <h3>{salon.name}</h3>
                  <p style={{ marginBottom: 0, fontSize: '0.92rem' }}>{salon.tag}</p>
                  <div className="salon-meta">
                    <span>
                      <MapPin size={14} />
                      {salon.city}
                    </span>
                    <span>
                      <Clock size={14} />
                      {salon.hours}
                    </span>
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ============ OWNER FEATURES (only for logged out users) ============ */}
      {isLoggedOut && (
        <section className="section" id="owners">
          <div className="container">
            <FadeIn className="section-head">
              <p className="eyebrow">For salon owners</p>
              <h2>Run your chair, not your calendar</h2>
              <p>
                Everything an owner needs to accept bookings without giving up
                control of the schedule.
              </p>
            </FadeIn>

            <div className="features-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
              {OWNER_FEATURES.map(({ Icon, title, text }, i) => (
                <FadeIn key={title} delay={i * 0.08}>
                  <div className="card card-hover" style={{ height: '100%' }}>
                    <span className="icon-badge">
                      <Icon size={20} />
                    </span>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </FadeIn>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ============ CTA BLOCK ============ */}
      <section className="section" style={{ paddingBottom: '5rem' }}>
        <div className="container">
          <FadeIn>
            <div className="cta-block text-center">
              <p className="eyebrow" style={{ justifyContent: 'center', color: '#050505' }}>
                <Scissors size={14} />
                Ready when you are
              </p>
              <h2>Your next appointment is one click away</h2>
              <p>
                {loading ? 'Create a free account to get started.' :
                 isLoggedOut ? 'Create a free account as a customer or bring your salon onto Nextcut today.' :
                 isOwner ? 'Manage your salon and accept bookings from your dashboard.' :
                 'Browse salons and book your next appointment.'}
              </p>
              <div className="cta-actions">
                {loading ? null : isLoggedOut ? (
                  <>
                    <Link to="/signup" className="btn btn-light btn-lg">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        Get started
                        <ArrowRight size={17} />
                      </span>
                    </Link>
                    <Link to="/signup" className="btn btn-outline-light btn-lg">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Store size={16} />
                        List your salon
                      </span>
                    </Link>
                  </>
                ) : isOwner ? (
                  <Link to="/owner/dashboard" className="btn btn-light btn-lg">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      <LayoutDashboard size={17} />
                      Go to dashboard
                    </span>
                  </Link>
                ) : isCustomer ? (
                  <Link to="/salons" className="btn btn-light btn-lg">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      Browse salons
                      <ArrowRight size={17} />
                    </span>
                  </Link>
                ) : null}
              </div>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ============ FOOTER ============ */}
      <Footer />
    </div>
  );
}
