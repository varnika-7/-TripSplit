import React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Clock,
  Footprints,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Trash2,
  TrainFront,
  X,
} from 'lucide-react';
import type { RouteLeg, RouteStop, TravelMode, Trip } from '../../types/trip';
import { localDateTime } from '../../domain/dates';
import { insertStopAt, moveStop, removeStopById } from '../../domain/route';
import { Badge, Button, Card } from '../../components/ui/Primitives';

const MODE_OPTIONS: {
  value: TravelMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'train', label: 'Train', icon: TrainFront },
  { value: 'car_cab', label: 'Car / Cab', icon: Car },
  { value: 'bus', label: 'Bus', icon: Bus },
  { value: 'flight', label: 'Flight', icon: Plane },
  { value: 'bike_two_wheeler', label: 'Bike / Two-Wheeler', icon: Bike },
  { value: 'walking', label: 'Walking', icon: Footprints },
];

function RouteMapPanel({ stops }: { stops: RouteStop[] }) {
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
        popup.textContent = `${stop.orderIndex + 1}. ${stop.name} ? ${stop.durationLabel}`;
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
      className="z-0 h-72 w-full rounded-sm border border-hairline"
    />
  );
}

export function ItineraryTab({
  trip,
  canEdit,
  canChangeEndpoints = true,
  onUpdateRoute,
}: {
  trip: Trip;
  canEdit: boolean;
  canChangeEndpoints?: boolean;
  onUpdateRoute: (stops: RouteStop[], legs: RouteLeg[], version: number | undefined) => Promise<void>;
}) {
  const [showAddForm, setShowAddForm] = React.useState(false);
  const [insertAfterIndex, setInsertAfterIndex] = React.useState<number>(
    Math.max(0, trip.stops.length - 2)
  );
  const [editingStopId, setEditingStopId] = React.useState<string | null>(null);

  // Add/Edit stop fields
  const editingEndpoint = trip.stops.some((stop) => stop.id === editingStopId && (stop.isOrigin || stop.isDestination));
  const [stopName, setStopName] = React.useState('');
  const [stopRegion, setStopRegion] = React.useState('');
  const [arrivalAt, setArrivalAt] = React.useState(`${trip.startDate}T11:00`);
  const [departureAt, setDepartureAt] = React.useState(`${trip.startDate}T16:00`);
  const [durationLabel, setDurationLabel] = React.useState('4 Hours');
  const [notes, setNotes] = React.useState('');
  const [incomingMode, setIncomingMode] = React.useState<TravelMode>('car_cab');

  const [latitude, setLatitude] = React.useState('');
  const [longitude, setLongitude] = React.useState('');
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [formVersion, setFormVersion] = React.useState(trip.routeVersion);

  const saveRoute = async (stops: RouteStop[], legs: RouteLeg[], version = trip.routeVersion) => {
    if (saving || !canEdit) return false;
    setSaving(true);
    setError('');
    try {
      await onUpdateRoute(stops, legs, version);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openInsertForm = (afterIdx: number) => {
    setEditingStopId(null);
    setInsertAfterIndex(afterIdx);
    setStopName('');
    setFormVersion(trip.routeVersion);
    setLatitude('');
    setLongitude('');
    setArrivalAt(localDateTime(trip.stops[afterIdx]?.departureAt ?? trip.startDate + 'T11:00'));
    setDepartureAt(localDateTime(trip.stops[afterIdx]?.departureAt ?? trip.startDate + 'T16:00'));
    setStopRegion('');
    setDurationLabel('1 Night');
    setNotes('');
    setShowAddForm(true);
  };

  const openEditForm = (stop: RouteStop) => {
    setEditingStopId(stop.id);
    setStopName(stop.name);
    setFormVersion(trip.routeVersion);
    setLatitude(stop.lat || stop.lng ? String(stop.lat) : '');
    setLongitude(stop.lat || stop.lng ? String(stop.lng) : '');
    setStopRegion(stop.region);
    setArrivalAt(localDateTime(stop.arrivalAt));
    setDepartureAt(localDateTime(stop.departureAt));
    setDurationLabel(stop.durationLabel);
    setNotes(stop.notes);
    setShowAddForm(true);
  };

  const handleSaveStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stopName.trim() || !localDateTime(arrivalAt) || !localDateTime(departureAt) || departureAt < arrivalAt) {
      setError('Enter a stop name and departure on or after arrival.');
      return;
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (Boolean(latitude) !== Boolean(longitude) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setError('Enter both coordinates, using latitude ?90 to 90 and longitude ?180 to 180.');
      return;
    }

    if (editingStopId) {
      const updatedStops = trip.stops.map((s) =>
        s.id === editingStopId
          ? {
              ...s,
              name: stopName.trim(),
              region: stopRegion.trim() || s.region,
              lat,
              lng,
              arrivalAt,
              departureAt,
              durationLabel: durationLabel.trim() || 'Stopover',
              notes: notes.trim(),
            }
          : s
      );
      if (!await saveRoute(updatedStops, trip.legs, formVersion)) return;
    } else {
      const newStop: Omit<RouteStop, 'orderIndex'> = {
        id: crypto.randomUUID(),
        name: stopName.trim(),
        region: stopRegion.trim() || 'Route Stop',
        arrivalAt,
        departureAt,
        durationLabel: durationLabel.trim() || 'Stopover',
        notes: notes.trim() || 'Added to itinerary.',
        lat,
        lng,
      };
      const { stops, legs } = insertStopAt(
        trip.stops,
        trip.legs,
        newStop,
        insertAfterIndex + 1,
        incomingMode
      );
      if (!await saveRoute(stops, legs, formVersion)) return;
    }
    setShowAddForm(false);
    setEditingStopId(null);
  };

  const handleLegModeChange = (legId: string, nextMode: TravelMode) => {
    const updatedLegs = trip.legs.map((l) =>
      l.id === legId ? { ...l, mode: nextMode } : l
    );
    void saveRoute(trip.stops, updatedLegs);
  };

  const handleMove = (stopId: string, dir: 'up' | 'down') => {
    const { stops, legs } = moveStop(trip.stops, trip.legs, stopId, dir);
    void saveRoute(stops, legs);
  };

  const handleDelete = (stopId: string) => {
    if (trip.stops.length <= 2) return;
    const { stops, legs } = removeStopById(trip.stops, trip.legs, stopId);
    void saveRoute(stops, legs);
  };

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-sm text-terracotta-ink">{error}</p>}
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            Journal Timeline · {trip.stops.length} Stops
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold text-olive sm:text-3xl">
            Itinerary &amp; Travel Modes
          </h1>
        </div>
        <Button
          variant="terracotta"
          disabled={!canEdit || saving}
          onClick={() => openInsertForm(Math.max(0, trip.stops.length - 2))}
          className="text-xs"
        >
          <Plus className="h-4 w-4" />
          Insert Stop
        </Button>
      </div>

      {/* Add / Edit Stop Drawer */}
      {showAddForm && (
        <Card className="p-5">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <h2 className="font-display text-lg font-semibold text-olive">
              {editingStopId ? 'Edit Journal Stop' : 'Insert New Stop'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-muted hover:text-olive"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleSaveStop} className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Location Name
              </label>
              <input
                type="text"
                required
                value={stopName}
                readOnly={editingEndpoint && !canChangeEndpoints}
                onChange={(e) => setStopName(e.target.value)}
                placeholder="City or landmark"
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Region / State
              </label>
              <input
                type="text"
                value={stopRegion}
                onChange={(e) => setStopRegion(e.target.value)}
                placeholder="Region"
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Duration of Stay
              </label>
              <input
                type="text"
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                placeholder="e.g. 2 Nights or 3 Hours"
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Arrival
              </label>
              <input
                type="datetime-local"
                value={arrivalAt}
                onChange={(e) => setArrivalAt(e.target.value)}
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-xs text-olive outline-none focus:border-olive"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Departure
              </label>
              <input
                type="datetime-local"
                value={departureAt}
                onChange={(e) => setDepartureAt(e.target.value)}
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-xs text-olive outline-none focus:border-olive"
              />
            </div>
            {!editingStopId && (
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Insert Position
                </label>
                <select
                  value={insertAfterIndex}
                  onChange={(e) => setInsertAfterIndex(Number(e.target.value))}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                >
                  {trip.stops.map((s, idx) => (
                    <option key={s.id} value={idx}>
                      After {idx + 1}. {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!editingStopId && (
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Travel Mode to Stop
                </label>
                <select
                  value={incomingMode}
                  onChange={(e) => setIncomingMode(e.target.value as TravelMode)}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                >
                  {MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <label className="text-xs text-muted">
                Latitude (optional)
                <input type="number" step="any" min="-90" max="90" value={latitude} onChange={(e) => setLatitude(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-hairline bg-parchment/40 px-2 py-2" />
              </label>
              <label className="text-xs text-muted">
                Longitude (optional)
                <input type="number" step="any" min="-180" max="180" value={longitude} onChange={(e) => setLongitude(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-hairline bg-parchment/40 px-2 py-2" />
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-mono text-[10px] uppercase text-muted">
                Journal Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Planned sights, reservations, or meeting point"
                className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={!canEdit || saving} variant="primary" className="w-full">
                {editingStopId ? 'Save Changes' : 'Add Stop to Route'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Journal Entries Timeline */}
        <div className="space-y-3 lg:col-span-7">
          {trip.stops.map((stop, idx) => {
            const nextLeg = trip.legs.find((l) => l.fromStopId === stop.id);
            const modeMeta = nextLeg
              ? MODE_OPTIONS.find((m) => m.value === nextLeg.mode) ?? MODE_OPTIONS[0]
              : null;
            const LegIcon = modeMeta?.icon;

            return (
              <div key={stop.id} className="space-y-3">
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border font-mono text-xs font-semibold ${
                          stop.isOrigin || stop.isDestination
                            ? 'border-olive bg-olive text-paper'
                            : 'border-hairline bg-parchment text-olive'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-semibold text-olive">
                            {stop.name}
                          </h3>
                          {stop.isOrigin && <Badge variant="olive">Origin</Badge>}
                          {stop.isDestination && (
                            <Badge variant="terracotta">Destination</Badge>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-muted">
                          {stop.region}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-sm border border-hairline bg-parchment px-2 py-1 font-mono text-[11px] text-olive">
                        <Clock className="h-3 w-3 text-terracotta" />
                        {stop.durationLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleMove(stop.id, 'up')}
                        disabled={!canEdit || saving || idx === 0 || (!canChangeEndpoints && (idx === 1 || Boolean(stop.isDestination)))}
                        title="Move stop earlier"
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(stop.id, 'down')}
                        disabled={!canEdit || saving || idx === trip.stops.length - 1 || (!canChangeEndpoints && (idx === trip.stops.length - 2 || Boolean(stop.isOrigin)))}
                        title="Move stop later"
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit || saving}
                        onClick={() => openEditForm(stop)}
                        title="Edit stop"
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {trip.stops.length > 2 && (
                        <button
                          type="button"
                          disabled={!canEdit || saving}
                          onClick={() => handleDelete(stop.id)}
                          title="Remove stop"
                          className="rounded-sm border border-hairline p-1.5 text-muted hover:border-terracotta hover:text-terracotta-ink"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {stop.notes && (
                    <p className="mt-3 text-sm leading-relaxed text-olive/90">
                      {stop.notes}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-4 border-t border-dashed border-hairline pt-3 font-mono text-[11px] text-muted">
                    <span>
                      Arrive:{' '}
                      {new Date(stop.arrivalAt).toLocaleString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span>
                      Depart:{' '}
                      {new Date(stop.departureAt).toLocaleString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </Card>

                {/* Dotted Connector + Editable Leg Transport Mode */}
                {nextLeg && modeMeta && LegIcon && (
                  <div className="ml-4 flex flex-wrap items-center justify-between gap-2 border-l-2 border-dotted border-sand pl-5 py-1">
                    <div className="flex flex-wrap items-center gap-2 rounded-sm border border-hairline bg-paper px-3 py-1.5 text-xs">
                      <LegIcon className="h-4 w-4 text-terracotta" />
                      <select
                        aria-label="Travel mode"
                        disabled={!canEdit || saving}
                        value={nextLeg.mode}
                        onChange={(e) =>
                          handleLegModeChange(
                            nextLeg.id,
                            e.target.value as TravelMode
                          )
                        }
                        className="bg-transparent font-medium text-olive outline-none cursor-pointer"
                      >
                        {MODE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <span className="text-hairline">|</span>
                      <span className="font-mono text-[11px] text-muted">
                        {nextLeg.estimatedDuration} · {nextLeg.distanceLabel}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={!canEdit || saving}
                      onClick={() => openInsertForm(idx)}
                      className="font-mono text-[11px] text-terracotta-ink hover:underline"
                    >
                      + Insert stop here
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Map Companion */}
        <div className="lg:col-span-5">
          <Card className="sticky top-24 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-terracotta" />
                <h2 className="font-display text-base font-semibold text-olive">
                  Route Atlas
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                OpenStreetMap
              </span>
            </div>
            <RouteMapPanel stops={trip.stops} />
            <p className="text-xs leading-relaxed text-muted">
              Stop sequence and coordinates update automatically as you insert,
              reorder, or remove stops.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
