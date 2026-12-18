import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2, Store, Scissors, CalendarClock, ArrowRight,
  CalendarDays, TrendingUp, IndianRupee, CalendarCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function OverviewTab({ business, onNavigate }) {
  const [serviceCount, setServiceCount] = useState(null);
  const [hoursCount,   setHoursCount]   = useState(null);
  const [stats,        setStats]        = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState('');

  const businessId = business?.id;

  const load = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [svc, hrs, st] = await Promise.all([
        supabase.from('services')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId),
        supabase.from('working_hours')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId),
        supabase.rpc('owner_get_stats'),
      ]);
      if (svc.error) throw svc.error;
      if (hrs.error) throw hrs.error;
      if (st.error)  throw st.error;
      setServiceCount(svc.count ?? 0);
      setHoursCount(hrs.count ?? 0);
      // rpc returns array of one row
      setStats(Array.isArray(st.data) ? st.data[0] : st.data);
    } catch (err) {
      setError(err.message || 'Could not load overview.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => { load(); }, [load]);

  const setup = [
    {
      key: 'profile',
      Icon: Store,
      title: 'Business profile',
      text: 'Name, description, address, city, phone, map link and one photo.',
      done: Boolean(business),
    },
    {
      key: 'services',
      Icon: Scissors,
      title: 'At least one service',
      text: 'Add what you offer with duration and price.',
      done: (serviceCount ?? 0) > 0,
    },
    {
      key: 'hours',
      Icon: CalendarClock,
      title: 'Working hours',
      text: 'Set open and close times for the days you operate.',
      done: (hoursCount ?? 0) > 0,
    },
  ];

  const doneCount = setup.filter(i => i.done).length;

  const statCards = stats ? [
    {
      Icon: CalendarDays,
      label: "Today's bookings",
      value: stats.today_count ?? 0,
      action: 'bookings',
    },
    {
      Icon: CalendarCheck,
      label: 'Upcoming',
      value: stats.upcoming_count ?? 0,
      action: 'bookings',
    },
    {
      Icon: CheckCircle2,
      label: 'Completed this month',
      value: stats.completed_month ?? 0,
      action: null,
    },
    {
      Icon: IndianRupee,
      label: 'Revenue this month',
      value: `₹${Number(stats.revenue_month ?? 0).toLocaleString('en-IN')}`,
      action: null,
    },
  ] : [];

  return (
    <div>
      <div className="section-head" style={{ marginBottom: '2rem' }}>
        <p className="eyebrow">Overview</p>
        <h2>Get your salon ready</h2>
        <p>
          {business
            ? `${doneCount} of ${setup.length} setup steps complete.`
            : 'Start by creating your business profile — services, hours and days off unlock after.'}
        </p>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {business && (
        <div className="alert-info" style={{ marginBottom: '1.5rem' }}>
          <CheckCircle2 size={16} />
          Current listing: <strong style={{ marginLeft: '0.25rem' }}>{business.name}</strong>
          {business.city ? ` · ${business.city}` : ''}
        </div>
      )}

      {/* Stats row */}
      {stats && (
        <div className="overview-stats">
          {statCards.map(({ Icon, label, value, action }) => (
            <div
              key={label}
              className={`overview-stat-card${action ? ' clickable' : ''}`}
              onClick={() => action && onNavigate(action)}
              role={action ? 'button' : undefined}
              tabIndex={action ? 0 : undefined}
              onKeyDown={action ? e => e.key === 'Enter' && onNavigate(action) : undefined}
            >
              <span className="icon-badge" style={{ width: 36, height: 36 }}>
                <Icon size={16} />
              </span>
              <div>
                <p className="stat-value">{value}</p>
                <p className="stat-label">{label}</p>
              </div>
              {action && <TrendingUp size={14} className="stat-arrow" />}
            </div>
          ))}
        </div>
      )}

      {/* Setup checklist */}
      <div className="checklist">
        {setup.map(({ key, Icon, title, text, done }) => (
          <div key={key} className={`check-item${done ? ' done' : ''}`}>
            <div className="check-info">
              <span className="check-icon">
                {done ? <CheckCircle2 size={19} /> : <Icon size={19} />}
              </span>
              <div>
                <p className="row-title">{title}</p>
                <p className="row-sub">{text}</p>
              </div>
            </div>
            <div className="row-actions">
              {done
                ? <span className="badge on"><CheckCircle2 size={12} />Done</span>
                : <span className="badge">Pending</span>
              }
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate(key)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  {done ? 'Manage' : 'Set up'}
                  <ArrowRight size={14} />
                </span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {loading && business && (
        <p className="field-hint mt-2">Loading overview data…</p>
      )}
    </div>
  );
}
