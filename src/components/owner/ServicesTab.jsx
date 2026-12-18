import { useCallback, useEffect, useState, useRef } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Scissors,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../ConfirmDialog';

const EMPTY_FORM = { name: '', duration: '', price: '', is_active: true };

export default function ServicesTab({ business }) {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [banner, setBanner] = useState(null);

  const [editing, setEditing] = useState(null); // null | 'new' | service id
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [confirmId, setConfirmId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  
  const loadedBusinessIdRef = useRef(null);

  const load = useCallback(async () => {
    if (!business?.id) {
      setLoading(false);
      return;
    }
    
    setLoading(true);
    setListError('');
    try {
      const { data, error } = await supabase
        .from('services')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setServices(data ?? []);
    } catch (err) {
      setListError(err.message || 'Could not load services.');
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

  const openNew = () => {
    setEditing('new');
    setForm(EMPTY_FORM);
    setErrors({});
    setBanner(null);
  };

  const openEdit = (svc) => {
    setEditing(svc.id);
    setForm({
      name: svc.name ?? '',
      duration: String(svc.duration_minutes ?? ''),
      price: String(svc.price ?? ''),
      is_active: Boolean(svc.is_active),
    });
    setErrors({});
    setBanner(null);
  };

  const closeForm = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
  };

  const setField = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    setErrors(prev => (prev[name] ? { ...prev, [name]: '' } : prev));
  };

  const validate = () => {
    const next = {};
    const name = form.name.trim();
    if (!name || name.length < 2) next.name = 'Service name must be at least 2 characters.';

    const duration = Number(form.duration);
    if (!form.duration || !Number.isInteger(duration) || duration < 5 || duration > 480) {
      next.duration = 'Duration must be a whole number of minutes between 5 and 480.';
    }

    const price = Number(form.price);
    if (form.price === '' || Number.isNaN(price) || price < 0) {
      next.price = 'Price must be zero or more.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBanner(null);

    if (!validate()) return;

    setSaving(true);
    try {
      const values = {
        name: form.name.trim(),
        duration_minutes: Number(form.duration),
        price: Number(Number(form.price).toFixed(2)),
        is_active: Boolean(form.is_active),
      };

      const result = editing === 'new'
        ? await supabase
            .from('services')
            .insert({ ...values, business_id: business.id })
            .select()
            .single()
        : await supabase
            .from('services')
            .update(values)
            .eq('id', editing)
            .select()
            .single();

      if (result.error) throw result.error;

      closeForm();
      await load();
      setBanner({ type: 'success', text: editing === 'new' ? 'Service added.' : 'Service updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not save the service.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (svc) => {
    setBanner(null);
    try {
      const { error } = await supabase
        .from('services')
        .update({ is_active: !svc.is_active })
        .eq('id', svc.id);
      if (error) throw error;
      setServices(prev => prev.map(s => (s.id === svc.id ? { ...s, is_active: !s.is_active } : s)));
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not change the service status.' });
    }
  };

  const handleDelete = async () => {
    const svc = services.find(s => s.id === confirmId);
    if (!svc) {
      setConfirmId(null);
      return;
    }

    setDeleting(true);
    try {
      const { error } = await supabase.from('services').delete().eq('id', svc.id);
      if (error) throw error;
      setServices(prev => prev.filter(s => s.id !== svc.id));
      setConfirmId(null);
      setBanner({ type: 'success', text: 'Service deleted.' });
    } catch (err) {
      const msg = err.message || '';
      const blocked = msg.toLowerCase().includes('booking');
      setBanner({
        type: 'error',
        text: blocked
          ? 'This service has bookings, so it cannot be deleted. Set it to inactive to keep the booking history.'
          : msg || 'Could not delete the service.',
      });
      setConfirmId(null);
    } finally {
      setDeleting(false);
    }
  };

  const serviceToConfirm = services.find(s => s.id === confirmId);

  return (
    <div>
      <div className="section-head" style={{ marginBottom: '2rem' }}>
        <p className="eyebrow">Services</p>
        <h2>Your service menu</h2>
        <p>Duration is in minutes and price in rupees.</p>
      </div>

      {banner?.type === 'success' && (
        <div className="alert-success"><CheckCircle2 size={16} />{banner.text}</div>
      )}
      {banner?.type === 'error' && (
        <div className="alert-error"><AlertCircle size={16} />{banner.text}</div>
      )}

      {!editing && (
        <button type="button" className="btn btn-primary" onClick={openNew}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <Plus size={16} />
            Add service
          </span>
        </button>
      )}

      {editing && (
        <form className="card mt-2" onSubmit={handleSave} noValidate>
          <h3>{editing === 'new' ? 'New service' : 'Edit service'}</h3>
          <div className="form-grid mt-2">
            <div className="form-group full">
              <label htmlFor="svc-name">Name</label>
              <input
                id="svc-name"
                value={form.name}
                onChange={e => setField('name', e.target.value)}
                placeholder="Signature Cut"
                disabled={saving}
              />
              {errors.name && <p className="field-error"><AlertCircle size={13} />{errors.name}</p>}
            </div>

            <div className="form-group">
              <label htmlFor="svc-duration">Duration (minutes)</label>
              <input
                id="svc-duration"
                type="number"
                min="5"
                max="480"
                step="1"
                value={form.duration}
                onChange={e => setField('duration', e.target.value)}
                placeholder="45"
                disabled={saving}
              />
              {errors.duration && <p className="field-error"><AlertCircle size={13} />{errors.duration}</p>}
            </div>

            <div className="form-group">
              <label htmlFor="svc-price">Price (₹)</label>
              <input
                id="svc-price"
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={e => setField('price', e.target.value)}
                placeholder="350"
                disabled={saving}
              />
              {errors.price && <p className="field-error"><AlertCircle size={13} />{errors.price}</p>}
            </div>

            <div className="form-group full">
              <label>Status</label>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={e => setField('is_active', e.target.checked)}
                  disabled={saving}
                />
                <span className="switch-track"><span className="switch-knob" /></span>
                <span className="switch-label">{form.is_active ? 'Active — bookable' : 'Inactive — hidden from booking'}</span>
              </label>
              <p className="field-hint">Deactivate instead of deleting when a service has bookings.</p>
            </div>
          </div>

          <div className="row-actions mt-2">
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              <span>{saving ? 'Saving…' : 'Save service'}</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={closeForm} disabled={saving}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <X size={14} />
                Cancel
              </span>
            </button>
          </div>
        </form>
      )}

      {loading && <p className="field-hint mt-3">Loading services…</p>}
      {listError && <div className="alert-error mt-2"><AlertCircle size={16} />{listError}</div>}

      {!loading && !listError && services.length === 0 && !editing && (
        <div className="empty-state mt-3">
          <Scissors size={26} />
          <h3>No services yet</h3>
          <p>Add your first service so customers can book it.</p>
        </div>
      )}

      {!loading && !listError && services.length > 0 && (
        <div className="row-list mt-3">
          {services.map(svc => (
            <div key={svc.id} className="row-item">
              <div className="row-main">
                <p className="row-title">{svc.name}</p>
                <p className="row-sub">
                  {svc.duration_minutes} min · ₹{Number(svc.price).toFixed(2)}
                </p>
              </div>
              <div className="row-actions">
                <span className={`badge ${svc.is_active ? 'on' : 'off'}`}>
                  {svc.is_active ? 'Active' : 'Inactive'}
                </span>
                <label className="switch" title={svc.is_active ? 'Set inactive' : 'Set active'}>
                  <input
                    type="checkbox"
                    checked={Boolean(svc.is_active)}
                    onChange={() => handleToggleActive(svc)}
                  />
                  <span className="switch-track"><span className="switch-knob" /></span>
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => openEdit(svc)}
                  aria-label={`Edit ${svc.name}`}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Pencil size={14} />
                    Edit
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setConfirmId(svc.id)}
                  aria-label={`Delete ${svc.name}`}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Trash2 size={14} />
                    Delete
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Delete this service?"
        message={`“${serviceToConfirm?.name ?? ''}” will be removed from your menu. If it has bookings, the database will keep the history and block the delete.`}
        confirmLabel="Delete service"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmId(null)}
      />
    </div>
  );
}
