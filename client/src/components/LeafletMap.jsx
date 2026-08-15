import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';

// Ensure default marker icons resolve under bundlers.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const SEVERITY_COLORS = { critical: '#d6332d', severe: '#e85449', moderate: '#f59e0b', minor: '#fcd34d' };

function severityIcon(sev) {
  return L.divIcon({
    className: '',
    html: `<div style="width:22px;height:22px;border-radius:50%;border:2px solid white;background:${SEVERITY_COLORS[sev] || '#3b5670'};box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

/**
 * Reusable Leaflet map wrapper.
 * props:
 *  - center: [lat,lng], zoom
 *  - markers: [{id, lat, lng, severity?, label?, color?, popup?, onClick?, icon?}]
 *  - polyline: [[lat,lng],...] or array of polylines
 *  - team: {lat,lng,color?,label?}
 *  - draggable: {lat,lng} -> calls onDragEnd(lat,lng)
 *  - onMapClick(lat,lng)
 *  - draggableIcon: custom html string
 *  - heat: [[lat,lng,intensity],...] -> Leaflet.heat overlay (risk zones)
 *  - heatOptions: {radius, blur, maxZoom, gradient, minOpacity, max}
 */
export function LeafletMap({
  center = [26.8467, 80.9462],
  zoom = 12,
  markers = [],
  polyline,
  team,
  draggable,
  onDragEnd,
  onMapClick,
  heat,
  heatOptions,
  className = 'h-[320px] w-full rounded-xl',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  const heatRef = useRef(null);
  const dragRef = useRef(null);
  const refs = useRef({ markers, polyline, team, onDragEnd, onMapClick, heat, heatOptions });

  useEffect(() => {
    refs.current = { markers, polyline, team, onDragEnd, onMapClick, heat, heatOptions };
  }, [markers, polyline, team, onDragEnd, onMapClick, heat, heatOptions]);

  // Re-center the map when the caller passes a new center (e.g. geolocation
  // resolving to the user's position). Skip until the map is initialised.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Array.isArray(center) || center.length < 2) return;
    if (!Number.isFinite(center[0]) || !Number.isFinite(center[1])) return;
    map.setView([center[0], center[1]], map.getZoom(), { animate: true });
  }, [center]);

  useEffect(() => {
    const map = L.map(containerRef.current, { center, zoom });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (onMapClick) map.on('click', (e) => refs.current.onMapClick?.(e.latlng.lat, e.latlng.lng));

    layersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      if (heatRef.current) map.removeLayer(heatRef.current);
      heatRef.current = null;
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render layers when data changes.
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;
    group.clearLayers();

    // Risk heat overlay — maintained independently of the marker layer group.
    if (heatRef.current) {
      map.removeLayer(heatRef.current);
      heatRef.current = null;
    }
    const heatPts = refs.current.heat;
    if (Array.isArray(heatPts) && heatPts.length) {
      heatRef.current = L.heatLayer(heatPts, {
        radius: 42,
        blur: 28,
        maxZoom: 16,
        minOpacity: 0.35,
        gradient: { 0.2: '#22c55e', 0.45: '#facc15', 0.7: '#f97316', 0.9: '#dc2626' },
        ...(refs.current.heatOptions || {}),
      }).addTo(map);
    }

    const { markers: m, polyline: pl, team: t, onDragEnd: ode } = refs.current;

    if (pl && pl.length > 1) {
      // Single polyline: [[lat,lng], ...] → first element is a [lat,lng] pair.
      if (Array.isArray(pl[0]) && !Array.isArray(pl[0][0])) {
        L.polyline(pl, { color: '#0d9488', weight: 4, opacity: 0.8 }).addTo(group);
      } else if (Array.isArray(pl[0][0])) {
        // Array of polylines: each element is its own [[lat,lng], ...] line.
        pl.forEach((line) => {
          if (line.length > 1) L.polyline(line, { color: '#0d9488', weight: 4, opacity: 0.8 }).addTo(group);
        });
      }
    }

    if (t?.lat) {
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:6px;background:${t.color || '#16a34a'};border:2px solid white;transform:rotate(45deg);box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([t.lat, t.lng], { icon }).addTo(group);
    }

    for (const mk of m || []) {
      const icon = mk.severity
        ? severityIcon(mk.severity)
        : L.divIcon({
            className: '',
            html: mk.iconHtml ||
              `<div style="width:16px;height:16px;border-radius:50%;background:${mk.color || '#0f766e'};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });
      const marker = L.marker([mk.lat, mk.lng], { icon });
      if (mk.popup) marker.bindPopup(mk.popup);
      if (mk.onClick) marker.on('click', () => mk.onClick(mk));
      marker.addTo(group);
    }

    if (draggable && ode) {
      const icon = severityIcon('severe');
      const marker = L.marker([draggable.lat, draggable.lng], { icon, draggable: true });
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        refs.current.onDragEnd?.(ll.lat, ll.lng);
      });
      marker.addTo(group);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, polyline, team, draggable, heat]);

  return <div ref={containerRef} className={`${className} z-0 rounded-xl overflow-hidden`} />;
}