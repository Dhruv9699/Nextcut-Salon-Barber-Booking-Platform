import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Copy,
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { WEEKDAYS } from '../../lib/weekdays';

// Single weekday convention (0=Sunday … 6=Saturday) comes from the shared
// constant. For the weekly FORM we display Mon–Sat then Sunday last.
const FORM_DAYS = [
  ...WEEKDAYS.filter(w => w.wd !== 0),
  WEEKDAYS.find(w => w.wd === 0),
];

const DEFAULT_OPEN  = '09:00';
const DEFAULT_CLOSE = '20:00';
const DRAFT_KEY = 'nextcut_draft_hours';

// A safe row for any weekday, even if state or a stored draft is malformed.
function defaultRow(wd) {
  return { open: DEFAULT_OPEN, close: DEFAULT_CLOSE, closed: wd === 0 };
}

function initialRows() {
  const rows = {};
  FORM_DAYS.forEach(({ wd }) => { rows[wd] = defaultRow(wd); });
  return rows;
}

// Coerce anything ("09:00:00", null, undefined) into a "HH:MM" string,
// falling back to the provided default when unusable.
function safeTime(value, fallback) {
  const s = String(value ?? '').slice(0, 5);
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

// Merge incoming rows (DB data or a draft) over the 7 safe defaults so every
// weekday always exists with usable values.
function sanitizeRows(input) {
  const next = initialRows();
  if (input && typeof input === 'object') {
    Object.keys(next).forEach(wd => {
      const r = input[wd];
      if (r && typeof r === 'object') {
        next[wd] = {
          open:  safeTime(r.open,  DEFAULT_OPEN),
          close: safeTime(r.close, DEFAULT_CLOSE),
          closed: Boolean(r.closed),
        };
      }
    });
  }
  return next;
}

// Build the weekly grid from saved rows.
// Semantics: a weekday with NO stored row means the shop is CLOSED that day.
// An empty database (no rows at all) is the only case that seeds the friendly
// Mon–Sat open defaults for first-time setup.
function rowsFromSaved(list) {
  const next = {};
  FORM_DAYS.forEach(({ wd }) => {
    next[wd] = { open: DEFAULT_OPEN, close: DEFAULT_CLOSE, closed: true };
  });
  let seen = 0;
  (list ?? []).forEach(r => {
    const wd = Number(r?.weekday);
    if (Number.isInteger(wd) && wd >= 0 && wd <= 6) {
      seen += 1;
      next[wd] = {
        open:  safeTime(r.open_time,  DEFAULT_OPEN),
        close: safeTime(r.close_time, DEFAULT_CLOSE),
        closed: false,
      };
    }
  });
  return seen === 0 ? initialRows() : next;
}

function minutesOf(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

function loadDraft(businessId) {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_KEY}_${businessId}`);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveDraft(businessId, rows) {
  try { sessionStorage.setItem(`${DRAFT_KEY}_${businessId}`, JSON.stringify(rows)); } catch { /* ignore */ }
}
function clearDraft(businessId) {
  try { sessionStorage.removeItem(`${DRAFT_KEY}_${businessId}`); } catch { /* ignore */ }
}

function hasUnsavedChanges(rows, savedData) {
  const savedMap = {};
  (savedData ?? []).forEach(r => {
    savedMap[r.weekday] = {
      open:  safeTime(r.open_time,  DEFAULT_OPEN),
      close: safeTime(r.close_time, DEFAULT_CLOSE),
    };
  });
  return FORM_DAYS.some(({ wd }) => {
    const row = rows[wd] ?? defaultRow(wd);
    const saved = savedMap[wd];
    if (row.closed && !saved) return false;
    if (!row.closed && !saved) return true;
    if (row.closed && saved) return true;
    return row.open !== saved.open || row.close !== saved.close;
  });
}

export default function HoursTab({ business }) {
  const [rows, setRows] = useState(initialRows);
  const [savedData, setSavedData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  // Whether the rows differ from the last server snapshot is DERIVED, not
  // stored — a stored flag always lags one render behind `rows`, which made
  // tab-switch timing able to lose a just-made edit (or resurrect a stale
  // draft). Deriving removes that race entirely.
  const [draftActive, setDraftActive] = useState(false);
  // Guards the draft machinery: "unsaved" only counts once a server snapshot
  // has actually been fetched. Without this, mount-time defaults vs an empty
  // snapshot look like edits and a defaults draft gets written — then
  // resurrected on every revisit.
  const [snapshotReady, setSnapshotReady] = useState(false);

  // Fetch — useCallback + useEffect([load]) so the tab always refetches when
  // it is remounted (OwnerDashboard keys the tab panel by the tab name).
  const load = useCallback(async () => {
    if (!business?.id) {
      setLoading(false);
      setLoadError('');
      return;
    }

    setLoading(true);
    setLoadError('');
    setBanner(null);

    try {
      const { data, error } = await supabase
        .from('working_hours')
        .select('weekday, open_time, close_time')
        .eq('business_id', business.id);

      if (error) throw error;

      const list = Array.isArray(data) ? data : [];
      setSavedData(list);
      setSnapshotReady(true);

      // Restore the draft ONLY when it genuinely differs from what is saved —
      // otherwise a stale or defaults-only draft is discarded on the spot.
      const draft = loadDraft(business.id);
      if (draft) {
        const candidate = sanitizeRows(draft);
        if (hasUnsavedChanges(candidate, list)) {
          setRows(candidate);
          setDraftActive(true);
          setBanner({ type: 'success', text: 'Restored your unsaved changes from before.' });
          return;
        }
        clearDraft(business.id);
      }
      setDraftActive(false);

      // Map the SAVED state back into the grid: stored row ⇒ Open with those
      // times; absent weekday ⇒ Closed. Only a completely empty table keeps
      // the Mon–Sat setup defaults.
      setRows(rowsFromSaved(list));
    } catch (err) {
      setLoadError(err.message || 'Could not load working hours.');
      // Keep whatever the owner last had on a failed refetch; only a shop
      // that has never loaded anything falls back to the 7 default rows.
      if (!snapshotReady) setRows(initialRows());
      setDraftActive(false);
    } finally {
      setLoading(false);
    }
  }, [business?.id, snapshotReady]);

  useEffect(() => { load(); }, [load]);

  const unsaved = useMemo(
    () => snapshotReady && hasUnsavedChanges(rows, savedData),
    [rows, savedData, snapshotReady],
  );

  // Draft stays in lockstep with the rows: written whenever they diverge from
  // the server snapshot, cleared the moment they match — but only after a
  // snapshot exists, so mount-time defaults can never seed a draft.
  useEffect(() => {
    if (!business?.id || !snapshotReady) return;
    if (unsaved) saveDraft(business.id, rows);
    else clearDraft(business.id);
  }, [rows, unsaved, snapshotReady, business?.id]);

  useEffect(() => {
    const handler = (e) => {
      if (!unsaved) return;
      e.preventDefault();
      e.returnValue = 'You have unsaved changes. Leave anyway?';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [unsaved]);

  const setRow = (wd, patch) => {
    setRows(prev => {
      const next = {
        ...prev,
        [wd]: { ...(prev[wd] ?? defaultRow(wd)), ...patch },
      };
      // Persist synchronously — but only once a snapshot exists, otherwise a
      // pre-fetch edit is still held by the form state itself.
      if (business?.id && snapshotReady) saveDraft(business.id, next);
      return next;
    });
    setFormErrors(prev => (prev[wd] ? { ...prev, [wd]: '' } : prev));
    setBanner(null);
  };

  const copyMondayToAll = () => {
    const monday = rows[1] ?? defaultRow(1);
    const next = {};
    FORM_DAYS.forEach(({ wd }) => { next[wd] = { ...monday }; });
    if (business?.id && snapshotReady) saveDraft(business.id, next);
    setRows(next);
    setFormErrors({});
    setBanner({ type: 'success', text: "Monday's hours copied to every day. Review and save." });
  };

  const validate = () => {
    const next = {};
    FORM_DAYS.forEach(({ wd }) => {
      const row = rows[wd] ?? defaultRow(wd);
      if (row.closed) return;
      if (!row.open || !row.close) {
        next[wd] = 'Set both open and close times, or mark the day closed.';
        return;
      }
      if (minutesOf(row.close) <= minutesOf(row.open)) {
        next[wd] = 'Close time must be after open time.';
      }
    });
    setFormErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBanner(null);

    if (!business?.id) return;
    if (!validate()) {
      setBanner({ type: 'error', text: 'Fix the highlighted days before saving.' });
      return;
    }

    setSaving(true);
    try {
      const openDays   = FORM_DAYS.filter(({ wd }) => !(rows[wd] ?? defaultRow(wd)).closed);
      const closedDays = FORM_DAYS.filter(({ wd }) =>  (rows[wd] ?? defaultRow(wd)).closed);

      if (openDays.length) {
        const inserts = openDays.map(({ wd }) => {
          const row = rows[wd] ?? defaultRow(wd);
          return {
            business_id: business.id,
            weekday: wd,
            open_time:  row.open,
            close_time: row.close,
          };
        });
        const { error } = await supabase
          .from('working_hours')
          .upsert(inserts, { onConflict: 'business_id,weekday' });
        if (error) throw error;
      }

      for (const { wd } of closedDays) {
        const { error } = await supabase
          .from('working_hours')
          .delete()
          .eq('business_id', business.id)
          .eq('weekday', wd);
        if (error) throw error;
      }

      // Authoritative post-save sync: refetch what the database actually
      // stored instead of trusting a locally built snapshot, so the tab can
      // never drift back to defaults after a successful save.
      setSnapshotReady(true);
      setDraftActive(false);
      clearDraft(business.id);
      await load();
      setBanner({ type: 'success', text: 'Working hours saved.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not save working hours.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate>
      <div className="section-head" style={{ marginBottom: '2rem' }}>
        <p className="eyebrow">Working hours</p>
        <h2>Your weekly schedule</h2>
        <p>Toggle a day closed to remove it from the booking calendar.</p>
      </div>

      {banner?.type === 'success' && (
        <div className="alert-success"><CheckCircle2 size={16} />{banner.text}</div>
      )}
      {banner?.type === 'error' && (
        <div className="alert-error"><AlertCircle size={16} />{banner.text}</div>
      )}
      {unsaved && !saving && !loading && (
        <div className="alert-warning">
          <AlertTriangle size={16} />You have unsaved changes.
          {draftActive && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ marginLeft: 'auto', flex: 'none' }}
              onClick={() => { clearDraft(business.id); setDraftActive(false); load(); }}
            >
              Discard restored changes
            </button>
          )}
        </div>
      )}

      {loading && (
        <p className="field-hint" style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <span className="loading-dot" style={{ width:8, height:8 }} />
          Loading your hours…
        </p>
      )}

      {loadError && (
        <div className="alert-error" style={{ alignItems:'flex-start' }}>
          <AlertCircle size={16} style={{ flex:'none', marginTop:2 }} />
          <span>{loadError}</span>
          <button type="button" className="btn btn-ghost btn-sm"
            style={{ marginLeft:'auto', flex:'none' }} onClick={load}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {!loading && (
        <>
          <div className="hours-list">
            {FORM_DAYS.map(({ wd, label }) => {
              const row = rows[wd] ?? defaultRow(wd);
              return (
                <div key={wd} className="hours-row">
                  <p className="hours-day">{label}</p>
                  <div className="hours-times">
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={!row.closed}
                        onChange={e => setRow(wd, { closed: !e.target.checked })}
                        disabled={saving}
                      />
                      <span className="switch-track"><span className="switch-knob" /></span>
                      <span className="switch-label">{row.closed ? 'Closed' : 'Open'}</span>
                    </label>
                    <input
                      type="time"
                      aria-label={`${label} open time`}
                      value={row.open}
                      onChange={e => setRow(wd, { open: safeTime(e.target.value, DEFAULT_OPEN) })}
                      disabled={saving || row.closed}
                    />
                    <span className="switch-label">to</span>
                    <input
                      type="time"
                      aria-label={`${label} close time`}
                      value={row.close}
                      onChange={e => setRow(wd, { close: safeTime(e.target.value, DEFAULT_CLOSE) })}
                      disabled={saving || row.closed}
                    />
                    {formErrors[wd] && (
                      <p className="field-error"><AlertCircle size={13} />{formErrors[wd]}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hours-actions">
            <button type="button" className="btn btn-ghost" onClick={copyMondayToAll} disabled={saving}>
              <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
                <Copy size={15} /> Copy Monday to all days
              </span>
            </button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
              <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
                <Save size={16} /> {saving ? 'Saving…' : 'Save hours'}
              </span>
            </button>
          </div>

          {!banner && (
            <p className="field-hint mt-2" style={{ display:'flex', alignItems:'center', gap:'0.45rem' }}>
              <CalendarClock size={13} className="text-accent" />
              Closed days remove their stored row; open days save one row each.
            </p>
          )}
        </>
      )}
    </form>
  );
}
