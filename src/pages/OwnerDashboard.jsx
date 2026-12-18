import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Store, LayoutDashboard, Scissors, CalendarClock,
  CalendarOff, AlertCircle, ArrowRight, CalendarDays, Users,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import FadeIn from '../components/FadeIn';
import OverviewTab        from '../components/owner/OverviewTab';
import BusinessProfileTab from '../components/owner/BusinessProfileTab';
import ServicesTab        from '../components/owner/ServicesTab';
import HoursTab           from '../components/owner/HoursTab';
import DaysOffTab         from '../components/owner/DaysOffTab';
import BookingsTab        from '../components/owner/BookingsTab';
import TeamTab            from '../components/owner/TeamTab';
import ErrorBoundary      from '../components/ErrorBoundary';

const TABS = [
  { key: 'overview',  label: 'Overview',        Icon: LayoutDashboard },
  { key: 'bookings',  label: 'Bookings',         Icon: CalendarDays    },
  { key: 'team',      label: 'Team',             Icon: Users           },
  { key: 'profile',   label: 'Business profile', Icon: Store           },
  { key: 'services',  label: 'Services',         Icon: Scissors        },
  { key: 'hours',     label: 'Working hours',    Icon: CalendarClock   },
  { key: 'daysoff',   label: 'Days off',         Icon: CalendarOff     },
];

const PROFILE_REQUIRED = ['services', 'hours', 'daysoff', 'bookings', 'team'];

export default function OwnerDashboard() {
  const { user, profile } = useAuth();
  const reduce = useReducedMotion();

  const [tab,             setTab]             = useState('overview');
  const [business,        setBusiness]        = useState(null);
  const [businessLoading, setBusinessLoading] = useState(true);
  const [businessError,   setBusinessError]   = useState('');
  const [tabNonce,        setTabNonce]        = useState(0); // bumps to remount a crashed tab

  const loadBusiness = useCallback(async () => {
    if (!user) return;
    setBusinessLoading(true);
    setBusinessError('');
    try {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .eq('owner_id', user.id)
        .maybeSingle();
      if (error) throw error;
      setBusiness(data ?? null);
    } catch (err) {
      setBusinessError(err.message || 'Could not load your business.');
    } finally {
      setBusinessLoading(false);
    }
  }, [user]);

  useEffect(() => { loadBusiness(); }, [loadBusiness]);

  const activeTab       = TABS.find(t => t.key === tab) ?? TABS[0];
  const needsProfile    = PROFILE_REQUIRED.includes(tab) && !business;

  return (
    <div className="dash-wrap">
      <div className="container">
        <motion.div
          className="dash-head"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="dash-avatar"><Store size={26} /></span>
          <div>
            <p className="eyebrow" style={{ marginBottom: '0.35rem' }}>Owner dashboard</p>
            <h2 style={{ marginBottom: 0 }}>Welcome back, {profile?.full_name || 'there'}</h2>
            <p className="dash-role preview-chip">
              <LayoutDashboard size={13} />
              Business owner account
            </p>
          </div>
        </motion.div>

        {businessError && (
          <div className="alert-error">
            <AlertCircle size={16} /> {businessError}
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={loadBusiness} style={{ marginLeft: 'auto' }}>
              Retry
            </button>
          </div>
        )}

        {/* Tab strip */}
        <div className="tabs" role="tablist" aria-label="Owner dashboard sections">
          {TABS.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`tab-btn${tab === key ? ' active' : ''}`}
              onClick={() => setTab(key)}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>

        {businessLoading ? (
          <div className="loading-screen" style={{ minHeight: '30vh' }}>
            <span className="loading-dot" aria-label="Loading" />
          </div>
        ) : (
          <div className="tab-panel" key={`${tab}-${tabNonce}`}>
            <FadeIn>
              <ErrorBoundary
                showHome={false}
                hint="This dashboard tab hit an unexpected error."
                onRetry={() => setTabNonce(n => n + 1)}
              >
              {needsProfile ? (
                <div className="card">
                  <span className="icon-badge"><Store size={20} /></span>
                  <h3>Create your business profile first</h3>
                  <p>
                    {activeTab.label} becomes available once your business profile
                    exists. It only takes a minute.
                  </p>
                  <button type="button" className="btn btn-primary mt-2"
                    onClick={() => setTab('profile')}>
                    <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
                      Create business profile <ArrowRight size={15} />
                    </span>
                  </button>
                </div>
              ) : tab === 'overview' ? (
                <OverviewTab business={business} onNavigate={setTab} />
              ) : tab === 'bookings' ? (
                <BookingsTab business={business} />
              ) : tab === 'team' ? (
                <TeamTab business={business} />
              ) : tab === 'profile' ? (
                <BusinessProfileTab business={business} onSaved={setBusiness} />
              ) : tab === 'services' ? (
                <ServicesTab business={business} />
              ) : tab === 'hours' ? (
                <HoursTab business={business} />
              ) : (
                <DaysOffTab business={business} />
              )}
              </ErrorBoundary>
            </FadeIn>
          </div>
        )}

        <p style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginTop:'2.5rem', fontSize:'0.85rem', color:'var(--text-dim)' }}>
          <Scissors size={14} className="text-accent" />
          Protected route — only owner accounts can view this page.
        </p>
      </div>
    </div>
  );
}
