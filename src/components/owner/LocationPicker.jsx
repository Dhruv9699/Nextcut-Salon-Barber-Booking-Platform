import { useEffect, useRef, useState } from 'react';
import {
  MapPin, Search, Crosshair, Trash2, AlertCircle,
  CheckCircle2, ChevronDown, Loader2,
} from 'lucide-react';
import { createMap, searchPlaces, reverseGeocode } from '../../lib/map';

const DEBOUNCE_MS = 1000; // ≤ 1 request/second against Nominatim

export default function LocationPicker({
  lat, lng, address, city, mapLink,
  onChange,            // ({ latitude, longitude }) => void
  onApplyAddress,      // ({ address, city }) => void — never silent overwrites
  onMapLinkChange,     // (string) => void
}) {
  const mapElRef = useRef(null);
  const mapRef   = useRef(null);

  const [query,      setQuery]      = useState('');
  const [results,    setResults]    = useState([]);
  const [searching,  setSearching]  = useState(false);
  const [searchError, setSearchError] = useState('');

  const [geoBusy,  setGeoBusy]  = useState(false);
  const [geoError, setGeoError] = useState('');

  // Reverse-geocoding offer: filled address/city awaiting the owner's decision
  const [offer, setOffer] = useState(null); // { address, city }
  const revAbortRef = useRef(null);

  const hasCoords = lat != null && lng != null;
  // Show the old-link fallback expanded only when it exists and no pin yet.
  const [showLink, setShowLink] = useState(Boolean(mapLink) && !hasCoords);

  // ── map lifecycle ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return undefined;
    mapRef.current = createMap(mapElRef.current, {
      lat: lat ?? 19.076, lng: lng ?? 72.8777,
      draggable: true,
      onPin: (pLat, pLng) => {
        onChange({ latitude: pLat, longitude: pLng });
        maybeReverse(pLat, pLng);
      },
      onClick: (cLat, cLng) => {
        onChange({ latitude: cLat, longitude: cLng });
        mapRef.current?.setPin(cLat, cLng);
        maybeReverse(cLat, cLng);
      },
    });
    return () => {
      mapRef.current?.map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the marker in sync when coordinates change from outside (search,
  // geolocation, reload of saved values).
  useEffect(() => {
    if (!mapRef.current) return;
    if (hasCoords) {
      mapRef.current.setPin(lat, lng);
      mapRef.current.panTo(lat, lng);
    }
  }, [lat, lng, hasCoords]);

  // ── reverse geocode when the pin moves (debounced + cancellable) ───────────
  useEffect(() => () => revAbortRef.current?.abort(), []);

  function maybeReverse(pLat, pLng) {
    revAbortRef.current?.abort();
    const ctl = new AbortController();
    revAbortRef.current = ctl;
    const t = setTimeout(async () => {
      try {
        const info = await reverseGeocode(pLat, pLng, ctl.signal);
        if (ctl.signal.aborted) return;
        // Offer only — never touch the owner's fields without confirmation.
        setOffer({
          address: info.address || '',
          city: info.city || '',
        });
      } catch { /* reverse geocoding is best-effort */ }
    }, 600);
    ctl.signal.addEventListener('abort', () => clearTimeout(t), { once: true });
  }

  // ── debounced place search ─────────────────────────────────────────────────
  const searchAbortRef = useRef(null);
  useEffect(() => () => searchAbortRef.current?.abort(), []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchError('');
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const ctl = new AbortController();
    searchAbortRef.current?.abort();
    searchAbortRef.current = ctl;
    const t = setTimeout(async () => {
      try {
        const rows = await searchPlaces(q, ctl.signal);
        if (ctl.signal.aborted) return;
        setResults(rows);
        setSearchError(rows.length ? '' : 'No places matched. Drop the pin manually below.');
      } catch (err) {
        if (ctl.signal.aborted || err.name === 'AbortError') return;
        setSearchError(err.message || 'Search failed. Retry or drop the pin manually.');
        setResults([]);
      } finally {
        if (!ctl.signal.aborted) setSearching(false);
      }
    }, DEBOUNCE_MS);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [query]);

  const pickResult = (r) => {
    setResults([]);
    setQuery(r.label.split(',')[0]);
    onChange({ latitude: r.lat, longitude: r.lon });
    mapRef.current?.setPin(r.lat, r.lon);
    mapRef.current?.panTo(r.lat, r.lon, 16);
  };

  const useMyLocation = () => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Your browser does not support location sharing.');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        const { latitude, longitude } = pos.coords;
        onChange({ latitude, longitude });
        mapRef.current?.setPin(latitude, longitude);
        mapRef.current?.panTo(latitude, longitude, 16);
        maybeReverse(latitude, longitude);
      },
      () => {
        setGeoBusy(false);
        setGeoError('Location permission denied. Search or drag the pin instead.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const clearLocation = () => {
    setOffer(null);
    onChange({ latitude: null, longitude: null });
    mapRef.current?.setPin(null, null);
  };

  const applyOffer = () => {
    onApplyAddress({ address: offer.address, city: offer.city });
    setOffer(null);
  };

  return (
    <div className="location-picker">
      {/* Search box */}
      <div className="loc-search">
        <Search size={15} />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search your shop name, area or address…"
          aria-label="Search for your shop location"
        />
        {searching && <Loader2 size={14} className="spin" aria-label="Searching" />}
      </div>
      <p className="field-hint loc-credit">Search powered by OpenStreetMap</p>

      {searchError && (
        <div className="alert-error" style={{ marginBottom: '0.75rem' }}>
          <AlertCircle size={14} /> {searchError}
        </div>
      )}

      {results.length > 0 && (
        <ul className="loc-results" role="listbox" aria-label="Place suggestions">
          {results.map((r, i) => (
            <li key={`${r.lat}-${r.lon}-${i}`}>
              <button type="button" onClick={() => pickResult(r)} title={r.label}>
                <MapPin size={13} /> <span>{r.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Reverse-geocode offer */}
      {offer && (offer.address || offer.city) && (
        <div className="alert-info" style={{ marginBottom: '0.75rem', alignItems: 'flex-start' }}>
          <MapPin size={15} style={{ flex: 'none', marginTop: 2 }} />
          <span>
            Fill the address fields from the pin?{' '}
            <em>{[offer.address, offer.city].filter(Boolean).join(', ')}</em>
          </span>
          <span className="offer-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={applyOffer}>
              <CheckCircle2 size={13} /> Use these
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOffer(null)}>
              Keep mine
            </button>
          </span>
        </div>
      )}

      {/* Map + pin */}
      <div className="loc-map-wrap">
        <div ref={mapElRef} className="loc-map" aria-label="Shop location map" />
        <p className="field-hint loc-hint">
          <MapPin size={12} /> Drag the pin to your shop&apos;s door.
        </p>
      </div>

      {/* Actions */}
      <div className="loc-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={useMyLocation} disabled={geoBusy}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Crosshair size={14} /> {geoBusy ? 'Locating…' : 'Use my current location'}
          </span>
        </button>
        {hasCoords && (
          <button type="button" className="btn btn-danger btn-sm" onClick={clearLocation}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Trash2 size={14} /> Clear location
            </span>
          </button>
        )}
      </div>

      {geoError && (
        <div className="alert-error" style={{ marginBottom: '0.75rem' }}>
          <AlertCircle size={14} /> {geoError}
        </div>
      )}

      {/* Saved coordinates */}
      {hasCoords ? (
        <p className="field-hint loc-coords">
          Saved coordinates: {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}
        </p>
      ) : (
        <p className="field-hint loc-coords">
          No pin yet — you can still save, and add the location any time.
        </p>
      )}

      {/* Optional legacy link fallback, collapsed by default */}
      <details className="loc-link-fallback" open={showLink}>
        <summary>
          <ChevronDown size={13} /> Or paste a map link instead
        </summary>
        <div className="form-group" style={{ marginTop: '0.6rem' }}>
          <input
            type="url"
            value={mapLink}
            onChange={e => onMapLinkChange(e.target.value)}
            placeholder="https://maps.google.com/?q=…"
            aria-label="Map link fallback"
          />
          <p className="field-hint">Used only when no pin is set.</p>
        </div>
      </details>
    </div>
  );
}
