import React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RouteStop } from '../../types/trip';

export default function RouteMapPanel({ stops }: { stops: RouteStop[] }) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = React.useState(false);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || mapError) return;

    let map: L.Map | undefined;
    try {
      map = L.map(el, { scrollWheelZoom: false });
      const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);

      tileLayer.once('tileerror', () => setMapError(true));
      const locatedStops = stops.filter((stop) => stop.lat !== 0 || stop.lng !== 0);
      const coords: [number, number][] = locatedStops.map((s) => [s.lat, s.lng]);
      if (coords.length > 1) {
        L.polyline(coords, {
          color: '#B96343',
          weight: 3,
          opacity: 0.9,
          dashArray: '6 6',
        }).addTo(map);
      }

      locatedStops.forEach((stop) => {
        const popup = document.createElement('span');
        popup.textContent = `${stop.orderIndex + 1}. ${stop.name} · ${stop.durationLabel}`;
        L.circleMarker([stop.lat, stop.lng], {
          radius: stop.isOrigin || stop.isDestination ? 7 : 5,
          fillColor: stop.isOrigin || stop.isDestination ? '#343F2E' : '#B96343',
          color: '#FFFDF6',
          weight: 2,
          fillOpacity: 1,
        })
          .bindPopup(popup)
          .addTo(map!);
      });

      if (coords.length === 1) map.setView(coords[0], 10);
      else if (coords.length > 1) {
        map.fitBounds(L.latLngBounds(coords), { padding: [28, 28] });
      }

      return () => {
        map?.remove();
      };
    } catch {
      map?.remove();
      setMapError(true);
    }
  }, [stops, mapError]);

  if (mapError || stops.every((stop) => stop.lat === 0 && stop.lng === 0)) {
    return (
      <div className="flex h-64 items-center justify-center rounded-sm border border-hairline bg-parchment p-6 text-center text-xs text-muted">
        {mapError ? 'Map tiles are unavailable.' : 'Add coordinates to a stop to show it on the map.'}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Interactive route map"
      className="z-0 h-72 w-full rounded-sm border border-hairline"
    />
  );
}
