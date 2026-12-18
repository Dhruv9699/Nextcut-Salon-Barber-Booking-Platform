import { useCallback, useEffect, useState, useRef } from 'react';
import {
  CalendarOff,
  CalendarPlus,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../ConfirmDialog';

function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function DaysOffTab({ business }) {
  const [days, setDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState('');
  const [dateError, setDateError] = useState('');
  const [adding, setAdding] = useState(false);
  const [banner, setBanner] = useState(null);

  const [confirmId, setConfirmId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  
  const loadedBusinessIdRef = useRef(null);

  const load = useCallback(async () => {
    if (!business?.id) {
      setLoading(false);
      return;
    }
    
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('time_off')
        .select('id, date')
        .eq('business_id', business.id)
        .gte('date', todayISO())
        .order('date', { ascending: true });

      if (error) throw error;
      setDays(data ?? []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not load days off.' });
    } finally {
      setLoading(false);
    }
  }, [business?.id]);

  useEffect(() => {
    // Only load if business id changed or not yet loaded
    if (!business?.id) {
      setLoading(false);
      return;
    }
    if (loadedBusinessIdRef.current === business.id) return;
    loadedBusinessIdRef.current = business.id;
    load();
  }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setBanner(null);
    setDateError('');

    if (!date) {
      setDateError('Pick a date first.');
      return;
    }
    if (date < todayISO()) {
      setDateError('Choose today or a future date.');
      return;
    }
    if (days.some(d => d.date === date)) {
      setDateError('That date is already marked as a day off.');
      return;
    }

    setAdding(true);
    try {
      const { data, error } = await supabase
        .from('time_off')
        .insert({ business_id: business.id, date })
        .select('id, date')
        .single();

      if (error) throw error;
      setDays(prev => [...prev, data].sort((a, b) => a.date.localeCompare(b.date)));
      setDate('');
      setBanner({ type: 'success', text: 'Day off added.' });
    } catch (err) {
      const msg = err.message || '';
      setBanner({
        type: 'error',
        text: msg.includes('duplicate')
          ? 'That date is already marked as a day off.'
          : msg || 'Could not add the day off.',
      });
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async () => {
    const target = days.find(d => d.id === confirmId);
    if (!target) {
      setConfirmId(null);
      return;
    }

    setDeleting(true);
    try {
      const { error } = await supabase.from('time_off').delete().eq('id', target.id);
      if (error) throw error;
      setDays(prev => prev.filter(d => d.id !== target.id));
      setConfirmId(null);
      setBanner({ type: 'success', text: 'Day off removed.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not remove the day off.' });
      setConfirmId(null);
    } finally {
      setDeleting(false);
    }
  };

  const dayToDelete = days.find(d => d.id === confirmId);

  return (
    <div>
      <div className="section-head" style={{ marginBottom: '2rem' }}>
        <p className="eyebrow">Days off</p>
        <h2>Holidays and breaks</h2>
        <p>Blocked dates stay closed for bookings. Only upcoming dates are listed.</p>
      </div>

      {banner?.type === 'success' && (
        <div className="alert-success"><CheckCircle2 size={16} />{banner.text}</div>
      )}
      {banner?.type === 'error' && (
        <div className="alert-error"><AlertCircle size={16} />{banner.text}</div>
      )}

      <form className="card" onSubmit={handleAdd} noValidate>
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="dayoff-date">Add a day off</label>
            <input
              id="dayoff-date"
              type="date"
              min={todayISO()}
              value={date}
              onChange={e => {
                setDate(e.target.value);
                setDateError('');
                setBanner(null);
              }}
              disabled={adding}
            />
            {dateError && <p className="field-error"><AlertCircle size={13} />{dateError}</p>}
          </div>
          <div className="form-group" style={{ alignSelf: 'end' }}>
            <button type="submit" className="btn btn-primary" disabled={adding || !date}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <CalendarPlus size={15} />
                {adding ? 'Adding…' : 'Add day off'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {loading && <p className="field-hint mt-3">Loading days off…</p>}

      {!loading && days.length === 0 && (
        <div className="empty-state mt-3">
          <CalendarOff size={26} />
          <h3>No upcoming days off</h3>
          <p>Add a date above to block it for bookings.</p>
        </div>
      )}

      {!loading && days.length > 0 && (
        <div className="row-list mt-3">
          {days.map(d => (
            <div key={d.id} className="row-item">
              <div className="row-main">
                <p className="row-title">{formatDate(d.date)}</p>
                <p className="row-sub">Closed for bookings</p>
              </div>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setConfirmId(d.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Trash2 size={14} />
                    Remove
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Remove this day off?"
        message={`${dayToDelete ? formatDate(dayToDelete.date) : 'This date'} will reopen for bookings.`}
        confirmLabel="Remove day off"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmId(null)}
      />
    </div>
  );
}
