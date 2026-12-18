import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Users, UserPlus, Pencil, Power, Camera, Upload, Trash2,
  CheckCircle2, AlertCircle, X, CalendarOff, CalendarPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmDialog from '../ConfirmDialog';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

const EMPTY_FORM = { name: '', speciality: '', bio: '', photo_url: '', active: true };

export default function TeamTab({ business }) {
  const { user } = useAuth();
  const fileInputRef = useRef(null);

  const [staff, setStaff]           = useState([]);
  const [services, setServices]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [listError, setListError] = useState('');
  const [banner, setBanner]       = useState(null);

  const [editing, setEditing]     = useState(null); // null | 'new' | staff id
  const [form, setForm]           = useState(EMPTY_FORM);
  const [formServices, setFormServices] = useState([]); // selected service ids
  const [errors, setErrors]       = useState({});
  const [saving, setSaving]       = useState(false);
  const [uploading, setUploading] = useState(false);

  const [daysOffByStaff, setDaysOffByStaff] = useState({}); // staffId → [{id,date}]
  const [dayInput, setDayInput]   = useState('');
  const [addingDay, setAddingDay] = useState(false);

  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [acting, setActing] = useState(false);

  const businessId = business?.id;

  // ── load staff + services + days off ──────────────────────────────────────
  const load = useCallback(async () => {
    if (!businessId) { setLoading(false); return; }
    setLoading(true);
    setListError('');
    try {
      const [staffRes, svcRes, offRes] = await Promise.all([
        supabase.from('staff').select('*').eq('business_id', businessId).order('created_at'),
        supabase.from('services').select('id,name,is_active')
          .eq('business_id', businessId).order('name'),
        supabase.from('staff_time_off').select('id,staff_id,date')
          .gte('date', todayISO()).order('date'),
      ]);
      if (staffRes.error) throw staffRes.error;
      if (svcRes.error)  throw svcRes.error;
      if (offRes.error)  throw offRes.error;

      const rows = staffRes.data ?? [];

      // Map of staff → service ids (one query per shop via join table read)
      const links = await Promise.all(
        rows.map(async (st) => {
          const { data, error } = await supabase
            .from('staff_services')
            .select('service_id')
            .eq('staff_id', st.id);
          if (error) throw error;
          return [st.id, (data ?? []).map(l => l.service_id)];
        })
      );
      const svcMap = Object.fromEntries(links);

      setStaff(rows.map(st => ({ ...st, service_ids: svcMap[st.id] ?? [] })));
      setServices((svcRes.data ?? []).filter(s => s.is_active));
      setDaysOffByStaff(prev => {
        const next = {};
        (offRes.data ?? []).forEach(r => {
          (next[r.staff_id] ||= []).push({ id: r.id, date: r.date });
        });
        rows.forEach(st => { if (!next[st.id]) next[st.id] = []; });
        return next;
      });
    } catch (err) {
      setListError(err.message || 'Could not load your team.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => { load(); }, [load]);

  // Services that no active barber performs (coverage notice)
  const uncoveredServices = (() => {
    const covered = new Set(staff.filter(s => s.active).flatMap(s => s.service_ids ?? []));
    return services.filter(s => !covered.has(s.id));
  })();

  // ── form helpers ────────────────────────────────────────────────────────────
  const openNew = () => {
    setEditing('new');
    setForm(EMPTY_FORM);
    setFormServices([]);
    setErrors({});
    setBanner(null);
  };

  const openEdit = (st) => {
    setEditing(st.id);
    setForm({
      name: st.name ?? '',
      speciality: st.speciality ?? '',
      bio: st.bio ?? '',
      photo_url: st.photo_url ?? '',
      active: Boolean(st.active),
    });
    setFormServices([...(st.service_ids ?? [])]);
    setErrors({});
    setBanner(null);
  };

  const closeForm = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormServices([]);
    setErrors({});
  };

  const setField = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    setErrors(prev => (prev[name] ? { ...prev, [name]: '' } : prev));
  };

  const toggleService = (id) => {
    setFormServices(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id],
    );
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = 'Barber name must be at least 2 characters.';
    }
    if (form.bio && form.bio.length > 500) next.bio = 'Bio must be 500 characters or fewer.';
    if (formServices.length === 0) {
      next.services = 'Pick at least one service this barber performs.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBanner(null);
    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      setBanner({ type: 'error', text: 'Photo must be a JPG, PNG or WebP image.' });
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setBanner({ type: 'error', text: 'Photo must be 2 MB or smaller.' });
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
      const path = `${user.id}/staff-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('business-photos')
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('business-photos').getPublicUrl(path);
      setForm(prev => ({ ...prev, photo_url: data.publicUrl }));
      setBanner({ type: 'success', text: 'Photo uploaded. Remember to save.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Photo upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (!validate()) {
      setBanner({ type: 'error', text: 'Fix the highlighted fields.' });
      return;
    }

    setSaving(true);
    try {
      const values = {
        business_id: businessId,
        name: form.name.trim(),
        speciality: form.speciality.trim() || null,
        bio: form.bio.trim() || null,
        photo_url: form.photo_url || null,
        active: Boolean(form.active),
      };

      let staffId;
      if (editing === 'new') {
        const { data, error } = await supabase
          .from('staff').insert(values).select('id').single();
        if (error) throw error;
        staffId = data.id;
      } else {
        staffId = editing;
        const { error } = await supabase.from('staff').update(values).eq('id', staffId);
        if (error) throw error;
      }

      // Replace the service checklist atomically enough: remove all, re-add.
      const { error: delErr } = await supabase
        .from('staff_services').delete().eq('staff_id', staffId);
      if (delErr) throw delErr;
      if (formServices.length) {
        const rows = formServices.map(sid => ({ staff_id: staffId, service_id: sid }));
        const { error: insErr } = await supabase.from('staff_services').insert(rows);
        if (insErr) throw insErr;
      }

      closeForm();
      await load();
      setBanner({ type: 'success', text: editing === 'new' ? 'Barber added.' : 'Barber updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not save the barber.' });
    } finally {
      setSaving(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    setActing(true);
    try {
      const nextActive = !deactivateTarget.active; // toggling allows re-activation
      const { error } = await supabase
        .from('staff').update({ active: nextActive }).eq('id', deactivateTarget.id);
      if (error) throw error;
      setDeactivateTarget(null);
      await load();
      setBanner({ type: 'success', text: nextActive ? 'Barber reactivated.' : 'Barber deactivated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not change the barber status.' });
      setDeactivateTarget(null);
    } finally {
      setActing(false);
    }
  };

  // Days off for the barber currently being edited
  const editingDaysOff = editing && editing !== 'new' ? (daysOffByStaff[editing] ?? []) : [];

  const addDayOff = async (e) => {
    e.preventDefault();
    if (!editing || editing === 'new' || !dayInput) return;
    if (dayInput < todayISO()) return;
    setAddingDay(true);
    try {
      const { data, error } = await supabase
        .from('staff_time_off').insert({ staff_id: editing, date: dayInput })
        .select('id,date').single();
      if (error) throw error;
      setDaysOffByStaff(prev => ({
        ...prev,
        [editing]: [...(prev[editing] ?? []), data].sort((a, b) => a.date.localeCompare(b.date)),
      }));
      setDayInput('');
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not add the day off.' });
    } finally {
      setAddingDay(false);
    }
  };

  const removeDayOff = async (row) => {
    try {
      const { error } = await supabase.from('staff_time_off').delete().eq('id', row.id);
      if (error) throw error;
      setDaysOffByStaff(prev => ({
        ...prev,
        [editing]: (prev[editing] ?? []).filter(d => d.id !== row.id),
      }));
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not remove the day off.' });
    }
  };

  return (
    <div>
      <div className="section-head" style={{ marginBottom: '1.5rem' }}>
        <p className="eyebrow">Team</p>
        <h2>Your barbers</h2>
        <p>Each barber has their own calendar. A slot is busy only when every eligible barber is booked.</p>
      </div>

      {banner?.type === 'success' && (
        <div className="alert-success"><CheckCircle2 size={16} />{banner.text}</div>
      )}
      {banner?.type === 'error' && (
        <div className="alert-error"><AlertCircle size={16} />{banner.text}</div>
      )}

      {/* Coverage notice */}
      {!loading && !listError && uncoveredServices.length > 0 && (
        <div className="alert-warning" style={{ alignItems: 'flex-start' }}>
          <AlertCircle size={16} style={{ flex: 'none', marginTop: 2 }} />
          <span>
            No active barber performs: <strong>{uncoveredServices.map(s => s.name).join(', ')}</strong>.
            Customers cannot book these services until you assign a barber to them.
          </span>
        </div>
      )}

      {!editing && (
        <button type="button" className="btn btn-primary" onClick={openNew}>
          <span style={{ display:'inline-flex', alignItems:'center', gap:'0.5rem' }}>
            <UserPlus size={16} /> Add barber
          </span>
        </button>
      )}

      {/* Add / edit form */}
      {editing && (
        <form className="card mt-2" onSubmit={handleSave} noValidate>
          <h3>{editing === 'new' ? 'New barber' : 'Edit barber'}</h3>

          <div className="form-grid mt-2">
            <div className="form-group">
              <label htmlFor="staff-name">Name</label>
              <input id="staff-name" value={form.name}
                onChange={e => setField('name', e.target.value)}
                placeholder="Rajesh" disabled={saving} />
              {errors.name && <p className="field-error"><AlertCircle size={13} />{errors.name}</p>}
            </div>

            <div className="form-group">
              <label htmlFor="staff-speciality">Speciality</label>
              <input id="staff-speciality" value={form.speciality}
                onChange={e => setField('speciality', e.target.value)}
                placeholder="Fades & tapers" disabled={saving} />
            </div>

            <div className="form-group full">
              <label htmlFor="staff-bio">Bio</label>
              <textarea id="staff-bio" className="form-textarea" rows={2} value={form.bio}
                onChange={e => setField('bio', e.target.value.slice(0, 500))}
                placeholder="Short intro customers will see" disabled={saving} />
              {errors.bio && <p className="field-error"><AlertCircle size={13} />{errors.bio}</p>}
            </div>

            <div className="form-group full">
              <label>Photo</label>
              <div className="photo-block">
                {form.photo_url ? (
                  <img src={form.photo_url} alt="Barber preview" className="photo-preview" />
                ) : (
                  <span className="photo-placeholder"><Camera size={22} /></span>
                )}
                <div className="photo-actions">
                  <input ref={fileInputRef} type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhoto} hidden />
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving || uploading}>
                    <span style={{ display:'inline-flex', alignItems:'center', gap:'0.45rem' }}>
                      <Upload size={14} /> {form.photo_url ? 'Replace photo' : 'Upload photo'}
                    </span>
                  </button>
                  <p className="field-hint">JPG, PNG or WebP · up to 2 MB.</p>
                  {uploading && <p className="field-hint">Uploading photo…</p>}
                </div>
              </div>
            </div>

            <div className="form-group full">
              <label>Services this barber performs</label>
              <div className="service-checklist">
                {services.map(svc => (
                  <label key={svc.id} className={`check-pill${formServices.includes(svc.id) ? ' on' : ''}`}>
                    <input type="checkbox" checked={formServices.includes(svc.id)}
                      onChange={() => toggleService(svc.id)} disabled={saving} />
                    <span>{svc.name}</span>
                  </label>
                ))}
                {services.length === 0 && (
                  <p className="field-hint">Add services first — a barber must perform at least one.</p>
                )}
              </div>
              {errors.services && <p className="field-error"><AlertCircle size={13} />{errors.services}</p>}
            </div>

            <div className="form-group full">
              <label>Status</label>
              <label className="switch">
                <input type="checkbox" checked={form.active}
                  onChange={e => setField('active', e.target.checked)} disabled={saving} />
                <span className="switch-track"><span className="switch-knob" /></span>
                <span className="switch-label">{form.active ? 'Active — bookable' : 'Inactive — hidden from booking'}</span>
              </label>
              <p className="field-hint">Barbers with bookings cannot be deleted; deactivate them instead.</p>
            </div>

            {/* Days off (edit mode only) */}
            {editing !== 'new' && (
              <div className="form-group full">
                <label>Days off for this barber</label>
                <div className="row-actions" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <input type="date" min={todayISO()} value={dayInput}
                    onChange={e => setDayInput(e.target.value)} className="filter-date"
                    disabled={saving || addingDay} />
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={addDayOff} disabled={saving || addingDay || !dayInput}>
                    <span style={{ display:'inline-flex', alignItems:'center', gap:'0.4rem' }}>
                      <CalendarPlus size={14} /> Add
                    </span>
                  </button>
                </div>
                <div className="daysoff-chips mt-1">
                  {editingDaysOff.map(d => (
                    <span key={d.id} className="daysoff-chip">
                      <CalendarOff size={12} /> {formatDate(d.date)}
                      <button type="button" className="chip-x" aria-label="Remove"
                        onClick={() => removeDayOff(d)} disabled={saving}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  {editingDaysOff.length === 0 && (
                    <p className="field-hint">No upcoming days off for this barber.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="row-actions mt-2">
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving || uploading}>
              <span>{saving ? 'Saving…' : 'Save barber'}</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={closeForm} disabled={saving}>
              <span style={{ display:'inline-flex', alignItems:'center', gap:'0.4rem' }}>
                <X size={14} /> Cancel
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Loading / error / empty */}
      {loading && <p className="field-hint mt-3">Loading your team…</p>}
      {listError && (
        <div className="alert-error mt-2">
          <AlertCircle size={16} /> {listError}
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={load}>
            Retry
          </button>
        </div>
      )}

      {!loading && !listError && staff.length === 0 && !editing && (
        <div className="empty-state mt-3">
          <Users size={26} />
          <h3>No barbers yet</h3>
          <p>Add your first barber so customers can book them.</p>
        </div>
      )}

      {/* Team list */}
      {!loading && !listError && staff.length > 0 && (
        <div className="row-list mt-3">
          {staff.map(st => (
            <div key={st.id} className="row-item">
              <div className="row-main" style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                {st.photo_url ? (
                  <img src={st.photo_url} alt={st.name} className="staff-avatar-img" style={{ width: 38, height: 38 }} />
                ) : (
                  <span className="staff-avatar-dot" style={{ width: 38, height: 38, fontSize: 15 }}>
                    {String(st.name || '?').charAt(0).toUpperCase()}
                  </span>
                )}
                <div>
                  <p className="row-title">{st.name}</p>
                  <p className="row-sub">
                    {st.speciality || 'Barber'} · performs {(st.service_ids ?? []).length} service(s)
                    {(daysOffByStaff[st.id] ?? []).length > 0 &&
                      ` · ${(daysOffByStaff[st.id] ?? []).length} day(s) off`}
                  </p>
                </div>
              </div>
              <div className="row-actions">
                <span className={`badge ${st.active ? 'on' : 'off'}`}>
                  {st.active ? 'Active' : 'Inactive'}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(st)}
                  aria-label={`Edit ${st.name}`}>
                  <span style={{ display:'inline-flex', alignItems:'center', gap:'0.35rem' }}>
                    <Pencil size={14} /> Edit
                  </span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => setDeactivateTarget(st)}>
                  <span style={{ display:'inline-flex', alignItems:'center', gap:'0.35rem' }}>
                    <Power size={14} /> {st.active ? 'Deactivate' : 'Reactivate'}
                  </span>
                </button>
                <button type="button" className="btn btn-danger btn-sm" disabled
                  title="Barbers with bookings can only be deactivated">
                  <span style={{ display:'inline-flex', alignItems:'center', gap:'0.35rem' }}>
                    <Trash2 size={14} /> Delete
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title={deactivateTarget?.active ? 'Deactivate this barber?' : 'Reactivate this barber?'}
        message={deactivateTarget?.active
          ? `${deactivateTarget.name} will stop appearing in booking. They cannot be deleted while bookings exist.`
          : `${deactivateTarget?.name ?? 'This barber'} will become bookable again.`}
        confirmLabel={deactivateTarget?.active ? 'Deactivate' : 'Reactivate'}
        busy={acting}
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
