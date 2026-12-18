// Shared Leaflet + OpenStreetMap helpers.
// No API keys anywhere: tiles are OSM, geocoding is Nominatim.

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
// Vite fixes for Leaflet's default marker icon (it resolves bare URLs otherwise)
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIconUrl from 'leaflet/dist/images/marker-icon.png';
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl,
});

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTR   = '&copy; OpenStreetMap contributors';
const NOMINATIM = 'https://nominatim.openstreetmap.org';

// ─── Nominatim search ────────────────────────────────────────────────────────
// Browsers cannot set a User-Agent header; Nominatim accepts the page referer
// plus Accept headers as identification, and we throttle to ≤1 request/second
// from the caller's debounce.
export async function searchPlaces(query, signal) {
  const url = `${NOMINATIM}/search?format=jsonv2&limit=6&addressdetails=1`
            + `&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Place search failed. Try again in a moment.');
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : []).map(r => ({
    label: String(r.display_name ?? ''),     // rendered as plain text by React
    lat:  Number(r.lat),
    lon:  Number(r.lon),
  })).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

// ─── Reverse geocoding (pin → address/city suggestion) ───────────────────────
export async function reverseGeocode(lat, lon, signal) {
  const url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1`
            + `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Could not look up this address.');
  const data = await res.json();
  const a = data?.address ?? {};
  const parts = [
    [a.house_number, a.road].filter(Boolean).join(' '),
    [a.neighbourhood, a.suburb, a.village, a.town].filter(Boolean)[0],
    a.city || a.city_district || a.county,
  ].filter(Boolean);
  return {
    address: parts.join(', ') || String(data.display_name ?? ''),
    city: a.city || a.city_district || a.county || a.state || '',
  };
}

// ─── Map factory ─────────────────────────────────────────────────────────────
/**
 * Creates an OSM Leaflet map with an optional draggable pin.
 * opts: { lat, lng, draggable, onPin(lat, lng), onClick(lat, lng), interactive }
 * Returns { map, marker, setPin(lat, lng) } — call map.remove() to clean up.
 */
export function createMap(el, opts = {}) {
  const { lat = 19.076, lng = 72.8777, zoom = 15,
          draggable = false, onPin, onClick, interactive = true } = opts;

  const map = L.map(el, {
    scrollWheelZoom: false,
    zoomControl: true,
    dragging: interactive,
    tap: interactive,
  }).setView([lat, lng], zoom);

  L.tileLayer(OSM_TILES, {
    attribution: `Search powered by OpenStreetMap · ${OSM_ATTR}`,
    maxZoom: 19,
  }).addTo(map);

  let marker = null;
  const ensureMarker = () => {
    if (!marker) {
      marker = L.marker([lat, lng], { draggable }).addTo(map);
      if (draggable) {
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          onPin?.(p.lat, p.lng);
        });
      }
    }
    return marker;
  };
  if (lat != null && lng != null) ensureMarker();

  map.on('click', (e) => {
    if (!interactive) return;
    onClick?.(e.latlng.lat, e.latlng.lng);
  });

  return {
    map,
    get marker() { return marker; },
    setPin(nextLat, nextLng) {
      if (nextLat == null || nextLng == null) {
        if (marker) { marker.remove(); marker = null; }
        return;
      }
      ensureMarker().setLatLng([nextLat, nextLng]);
    },
    panTo(nextLat, nextLng, nextZoom) {
      map.setView([nextLat, nextLng], nextZoom ?? map.getZoom());
    },
  };
}

// Google Maps deep link from coordinates (customer "Open in Maps")
export function googleMapsUrl(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
