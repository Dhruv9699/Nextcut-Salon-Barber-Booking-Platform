import { useEffect, useRef, useState } from 'react';
import {
  Upload, Trash2, Save, Camera,
  CheckCircle2, AlertCircle, AlertTriangle, QrCode,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import LocationPicker from './LocationPicker';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const DRAFT_KEY = 'nextcut_draft_business_profile';

function photoPathFromUrl(url) {
  const marker = '/object/public/business-photos/';
  const idx = url?.indexOf(marker);
  if (idx === -1) return null;
  try {
    return decodeURIComponent(url.slice(idx + marker.length));
  } catch {
    return null;
  }
}

function loadDraft(businessId) {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_KEY}_${businessId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveDraft(businessId, data) {
  try {
    sessionStorage.setItem(`${DRAFT_KEY}_${businessId}`, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

function clearDraft(businessId) {
  try {
    sessionStorage.removeItem(`${DRAFT_KEY}_${businessId}`);
  } catch {
    // Ignore
  }
}

function hasUnsavedChanges(form, photoUrl, business) {
  if (!business) return Object.values(form).some(v => v.trim());
  return (
    form.name !== (business.name ?? '') ||
    form.description !== (business.description ?? '') ||
    form.address !== (business.address ?? '') ||
    form.city !== (business.city ?? '') ||
    form.phone !== (business.phone ?? '') ||
    form.map_link !== (business.map_link ?? '') ||
    (form.latitude ?? null) !== (business.latitude != null ? Number(business.latitude) : null) ||
    (form.longitude ?? null) !== (business.longitude != null ? Number(business.longitude) : null) ||
    photoUrl !== (business.photo_url ?? '')
  );
}

export default function BusinessProfileTab({ business, onSaved }) {
  const { user } = useAuth();
  const fileInputRef = useRef(null);
  const loadedBusinessIdRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    description: '',
    address: '',
    city: '',
    phone: '',
    map_link: '',
    latitude: null,
    longitude: null,
  });
  const [photoUrl, setPhotoUrl] = useState('');
  const [pendingPath, setPendingPath] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [removedPreviousPath, setRemovedPreviousPath] = useState(null);
  const [unsavedChanges, setUnsavedChanges] = useState(false);

  // UPI
  const [upiId,   setUpiId]   = useState('');
  const [upiName, setUpiName] = useState('');
  const [upiErr,  setUpiErr]  = useState({});
  const [upiSaving, setUpiSaving] = useState(false);

  // Load form data only when business id changes (not on every render)
  useEffect(() => {
    const businessId = business?.id ?? 'new';
    
    // Only load if this is a different business than what we've already loaded
    if (loadedBusinessIdRef.current === businessId) return;
    loadedBusinessIdRef.current = businessId;
    
    // Try to restore draft first
    const draft = loadDraft(businessId);
    if (draft) {
      setForm(draft.form);
      setPhotoUrl(draft.photoUrl ?? '');
      setBanner({ type: 'success', text: 'Restored your unsaved changes from before.' });
    } else {
      setForm({
        name: business?.name ?? '',
        description: business?.description ?? '',
        address: business?.address ?? '',
        city: business?.city ?? '',
        phone: business?.phone ?? '',
        map_link: business?.map_link ?? '',
        latitude: business?.latitude != null ? Number(business.latitude) : null,
        longitude: business?.longitude != null ? Number(business.longitude) : null,
      });
      setPhotoUrl(business?.photo_url ?? '');
    }
    
    setPendingPath(null);
    setRemovedPreviousPath(null);
    setErrors({});
    // load UPI settings
    if (business?.id) {
      supabase.from('business_payment')
        .select('upi_id, upi_name')
        .eq('business_id', business.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data) { setUpiId(data.upi_id ?? ''); setUpiName(data.upi_name ?? ''); }
          else       { setUpiId(''); setUpiName(''); }
        });
    }
  }, [business?.id]);

  // Track unsaved changes
  useEffect(() => {
    setUnsavedChanges(hasUnsavedChanges(form, photoUrl, business));
  }, [form, photoUrl, business]);

  // Save draft when form changes
  useEffect(() => {
    if (unsavedChanges) {
      saveDraft(business?.id ?? 'new', { form, photoUrl });
    }
  }, [form, photoUrl, unsavedChanges, business?.id]);

  // beforeunload warning
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (unsavedChanges) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };
    
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [unsavedChanges]);

  const setField = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    setErrors(prev => (prev[name] ? { ...prev, [name]: '' } : prev));
    setBanner(null);
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = 'Business name must be at least 2 characters.';
    }
    if (!form.address.trim() || form.address.trim().length < 4) {
      next.address = 'Address is required (at least 4 characters).';
    }
    if (!form.city.trim() || form.city.trim().length < 2) {
      next.city = 'City is required.';
    }
    const phone = form.phone.trim();
    if (phone && !/^[+\d][\d\s+-]{5,17}$/.test(phone)) {
      next.phone = 'Enter a valid phone number (6–18 digits, spaces, + or -).';
    }
    const map = form.map_link.trim();
    if (map && !/^https?:\/\/.+/i.test(map)) {
      next.map_link = 'Map link must start with http:// or https://.';
    }
    // Coordinates are optional, but when present both must be in range.
    const laRaw = form.latitude, loRaw = form.longitude;
    if (laRaw != null || loRaw != null) {
      const la = Number(laRaw), lo = Number(loRaw);
      if (laRaw == null || loRaw == null || Number.isNaN(la) || Number.isNaN(lo)
          || la < -90 || la > 90 || lo < -180 || lo > 180) {
        next.location = 'Location must be a latitude (-90..90) and a longitude (-180..180).';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleFileSelected = async (e) => {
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
      const path = `${user.id}/photo-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('business-photos')
        .upload(path, file, { contentType: file.type, upsert: false });

      if (upErr) throw upErr;

      const { data } = supabase.storage.from('business-photos').getPublicUrl(path);
      setPhotoUrl(data.publicUrl);
      setPendingPath(path);
      setBanner({ type: 'success', text: 'Photo uploaded. Remember to save your profile.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Photo upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = async () => {
    setBanner(null);
    const previousPath = pendingPath || photoPathFromUrl(photoUrl);
    setPhotoUrl('');
    setPendingPath(null);
    if (pendingPath) {
      try {
        await supabase.storage.from('business-photos').remove([pendingPath]);
      } catch {
        // Best effort; the row update below still clears the reference.
      }
    }
    if (business?.photo_url && !pendingPath) {
      setRemovedPreviousPath(previousPath);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBanner(null);

    if (!validate()) {
      setBanner({ type: 'error', text: 'Please fix the highlighted fields.' });
      return;
    }

    setSaving(true);
    try {
      const values = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        address: form.address.trim(),
        city: form.city.trim(),
        phone: form.phone.trim() || null,
        map_link: form.map_link.trim() || null,
        photo_url: photoUrl || null,
        latitude:  form.latitude  == null ? null : Number(form.latitude),
        longitude: form.longitude == null ? null : Number(form.longitude),
      };

      let result;
      if (business) {
        result = await supabase
          .from('businesses')
          .update(values)
          .eq('id', business.id)
          .select()
          .single();
      } else {
        result = await supabase
          .from('businesses')
          .insert({ ...values, owner_id: user.id })
          .select()
          .single();
      }

      if (result.error) throw result.error;

      // Clean up any replaced/removed photo objects (best effort)
      const stalePaths = [removedPreviousPath, pendingPath && business?.photo_url !== photoUrl ? photoPathFromUrl(business.photo_url) : null]
        .filter(Boolean)
        .filter(p => p !== photoPathFromUrl(photoUrl));
      if (stalePaths.length) {
        try {
          await supabase.storage.from('business-photos').remove(stalePaths);
        } catch {
          // Ignore cleanup failures.
        }
      }

      setPendingPath(null);
      setRemovedPreviousPath(null);
      clearDraft(business?.id ?? 'new');
      setUnsavedChanges(false);
      loadedBusinessIdRef.current = result.data?.id ?? business?.id ?? 'new';
      onSaved?.(result.data);
      setBanner({
        type: 'success',
        text: (business ? 'Business profile updated.' : 'Business profile created.')
          + (values.latitude == null ? ' Tip: add your shop location so customers see a map.' : ''),
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not save your business profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate>
      <div className="section-head" style={{ marginBottom: '2rem' }}>
        <p className="eyebrow">Business profile</p>
        <h2>{business ? 'Edit your listing' : 'Create your listing'}</h2>
        <p>Customers will see this information when browsing salons.</p>
      </div>

      {banner?.type === 'success' && (
        <div className="alert-success"><CheckCircle2 size={16} />{banner.text}</div>
      )}
      {banner?.type === 'error' && (
        <div className="alert-error"><AlertCircle size={16} />{banner.text}</div>
      )}
      {unsavedChanges && !saving && (
        <div className="alert-warning"><AlertTriangle size={16} />You have unsaved changes.</div>
      )}

      <div className="card">
        <div className="form-grid">
          <div className="form-group full">
            <label htmlFor="biz-name">Business name</label>
            <input
              id="biz-name"
              value={form.name}
              onChange={e => setField('name', e.target.value)}
              placeholder="Fades & Blades"
              disabled={saving}
            />
            {errors.name && <p className="field-error"><AlertCircle size={13} />{errors.name}</p>}
          </div>

          <div className="form-group full">
            <label htmlFor="biz-desc">Description</label>
            <input
              id="biz-desc"
              value={form.description}
              onChange={e => setField('description', e.target.value)}
              placeholder="What makes your salon special"
              disabled={saving}
            />
            <p className="field-hint">Optional.</p>
          </div>

          <div className="form-group">
            <label htmlFor="biz-address">Address</label>
            <input
              id="biz-address"
              value={form.address}
              onChange={e => setField('address', e.target.value)}
              placeholder="Street and number"
              disabled={saving}
            />
            {errors.address && <p className="field-error"><AlertCircle size={13} />{errors.address}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="biz-city">City</label>
            <input
              id="biz-city"
              value={form.city}
              onChange={e => setField('city', e.target.value)}
              placeholder="City"
              disabled={saving}
            />
            {errors.city && <p className="field-error"><AlertCircle size={13} />{errors.city}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="biz-phone">Phone</label>
            <input
              id="biz-phone"
              value={form.phone}
              onChange={e => setField('phone', e.target.value)}
              placeholder="+91 98765 43210"
              disabled={saving}
            />
            {errors.phone && <p className="field-error"><AlertCircle size={13} />{errors.phone}</p>}
          </div>

          <div className="form-group full">
            <label>Shop location</label>
            <LocationPicker
              lat={form.latitude}
              lng={form.longitude}
              address={form.address}
              city={form.city}
              mapLink={form.map_link}
              onChange={({ latitude, longitude }) =>
                setForm(prev => ({ ...prev, latitude, longitude }))}
              onApplyAddress={({ address, city }) =>
                setForm(prev => ({
                  ...prev,
                  address: address || prev.address,
                  city: city || prev.city,
                }))}
              onMapLinkChange={value => setField('map_link', value)}
            />
            {errors.location && (
              <p className="field-error"><AlertCircle size={13} />{errors.location}</p>
            )}
          </div>

          <div className="form-group full">
            <label>Photo</label>
            <div className="photo-block">
              {photoUrl ? (
                <img src={photoUrl} alt="Business preview" className="photo-preview" />
              ) : (
                <span className="photo-placeholder"><Camera size={22} /></span>
              )}
              <div className="photo-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileSelected}
                  hidden
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving || uploading}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Upload size={14} />
                    {photoUrl ? 'Replace photo' : 'Upload photo'}
                  </span>
                </button>
                {photoUrl && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleRemovePhoto}
                    disabled={saving || uploading}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Trash2 size={14} />
                      Remove photo
                    </span>
                  </button>
                )}
                <p className="field-hint">
                  JPG, PNG or WebP · up to 2 MB · uploaded to your private folder.
                </p>
                {uploading && <p className="field-hint">Uploading photo…</p>}
              </div>
            </div>
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-lg mt-3" disabled={saving || uploading}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <Save size={16} />
            {saving ? 'Saving…' : business ? 'Save changes' : 'Create profile'}
          </span>
        </button>
      </div>

      {/* UPI section — separate save so it doesn't block the main form */}
      {business && (
        <div className="card" style={{ marginTop: '2rem' }}>
          <h3 style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginBottom:'0.5rem' }}>
            <QrCode size={18} className="text-accent" /> Online payment (UPI)
          </h3>
          <p className="field-hint" style={{ marginTop: 0 }}>
            Customers will see a QR code for this UPI ID. You confirm payments yourself in your UPI app.
          </p>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="upi-id">UPI ID</label>
              <input id="upi-id" value={upiId}
                onChange={e => { setUpiId(e.target.value.trim()); setUpiErr({}); }}
                placeholder="yourname@upi" disabled={upiSaving} />
              {upiErr.id && <p className="field-error"><AlertCircle size={13} />{upiErr.id}</p>}
            </div>
            <div className="form-group">
              <label htmlFor="upi-name">Payee name</label>
              <input id="upi-name" value={upiName}
                onChange={e => { setUpiName(e.target.value); setUpiErr({}); }}
                placeholder="Your name or shop name" disabled={upiSaving}
                maxLength={60} />
              {upiErr.name && <p className="field-error"><AlertCircle size={13} />{upiErr.name}</p>}
            </div>
          </div>
          <div className="row-actions mt-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={upiSaving}
              onClick={async () => {
                const errs = {};
                if (!upiId) errs.id = 'UPI ID is required.';
                else if (!UPI_REGEX.test(upiId)) errs.id = 'Enter a valid UPI ID (e.g. name@bank).';
                if (!upiName.trim()) errs.name = 'Payee name is required.';
                if (Object.keys(errs).length) { setUpiErr(errs); return; }
                setUpiSaving(true);
                try {
                  const { error } = await supabase.from('business_payment').upsert({
                    business_id: business.id,
                    upi_id: upiId.trim(),
                    upi_name: upiName.trim(),
                    updated_at: new Date().toISOString(),
                  }, { onConflict: 'business_id' });
                  if (error) throw error;
                  setBanner({ type: 'success', text: 'UPI payment details saved.' });
                } catch (err) {
                  setBanner({ type: 'error', text: err.message || 'Could not save UPI details.' });
                } finally {
                  setUpiSaving(false);
                }
              }}>
              {upiSaving ? 'Saving…' : 'Save UPI'}
            </button>
            {upiId && (
              <button type="button" className="btn btn-danger btn-sm" disabled={upiSaving}
                onClick={async () => {
                  setUpiSaving(true);
                  try {
                    const { error } = await supabase.from('business_payment')
                      .delete().eq('business_id', business.id);
                    if (error) throw error;
                    setUpiId(''); setUpiName('');
                    setBanner({ type: 'success', text: 'UPI payment removed.' });
                  } catch (err) {
                    setBanner({ type: 'error', text: err.message || 'Could not remove UPI.' });
                  } finally {
                    setUpiSaving(false);
                  }
                }}>
                Remove UPI
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
