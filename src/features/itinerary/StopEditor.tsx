import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Button, Card } from '../../components/ui/Primitives';
import { localDateTime } from '../../domain/dates';
import { parseStopDraft, type StopDraftFields } from '../../domain/stopDraft';
import { insertStopAt } from '../../domain/route';
import type { RouteLeg, RouteStop, TravelMode, Trip } from '../../types/trip';
import { MODE_OPTIONS } from './travelModes';

export type StopEditorTarget =
  | { kind: 'edit'; stop: RouteStop; version?: number }
  | { kind: 'insert'; afterIndex: number; version?: number };

const label = 'mb-1 block font-mono text-[10px] uppercase text-muted';
const input = 'w-full min-w-0 rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive';

export function StopEditor({ trip, target, canEdit, canChangeEndpoints, saving, onSave, onClose }: {
  trip: Trip;
  target: StopEditorTarget;
  canEdit: boolean;
  canChangeEndpoints: boolean;
  saving: boolean;
  onSave: (stops: RouteStop[], legs: RouteLeg[], version?: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const editingStop = target.kind === 'edit' ? target.stop : undefined;
  const [afterIndex, setAfterIndex] = useState(target.kind === 'insert' ? target.afterIndex : 0);
  const [mode, setMode] = useState<TravelMode>('car_cab');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<StopDraftFields>(() => {
    const preceding = trip.stops[afterIndex]?.departureAt;
    return {
      name: editingStop?.name ?? '', region: editingStop?.region ?? '',
      durationLabel: editingStop?.durationLabel ?? '1 Night', notes: editingStop?.notes ?? '',
      arrivalAt: localDateTime(editingStop?.arrivalAt ?? preceding ?? trip.startDate + 'T11:00'),
      departureAt: localDateTime(editingStop?.departureAt ?? preceding ?? trip.startDate + 'T16:00'),
      latitude: editingStop && (editingStop.lat || editingStop.lng) ? String(editingStop.lat) : '',
      longitude: editingStop && (editingStop.lat || editingStop.lng) ? String(editingStop.lng) : '',
    };
  });
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => { nameInput.current?.focus(); }, []);
  const endpointLocked = Boolean((editingStop?.isOrigin || editingStop?.isDestination) && !canChangeEndpoints);
  const insertOptions = canChangeEndpoints ? trip.stops : trip.stops.slice(0, -1);

  function update(field: keyof StopDraftFields, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving) return;
    const parsed = parseStopDraft(draft, editingStop);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError('');
    const route = editingStop
      ? { stops: trip.stops.map((stop) => stop.id === editingStop.id ? { ...stop, ...parsed.fields } : stop), legs: trip.legs }
      : insertStopAt(trip.stops, trip.legs, { id: crypto.randomUUID(), ...parsed.fields }, afterIndex + 1, mode);
    if (await onSave(route.stops, route.legs, target.version)) onClose();
  }

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between border-b border-hairline pb-3">
        <h2 className="font-display text-lg font-semibold text-olive">{editingStop ? 'Edit Journal Stop' : 'Insert New Stop'}</h2>
        <button type="button" aria-label="Close stop form" disabled={saving} onClick={onClose}
          className="grid min-h-10 min-w-10 place-items-center text-muted hover:text-olive"><X className="h-4 w-4" /></button>
      </div>
      <form id="stop-editor" aria-busy={saving} onSubmit={(event) => void submit(event)} className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="stop-location-name" className={label}>Location Name</label>
          <input id="stop-location-name" ref={nameInput} required readOnly={endpointLocked}
            value={draft.name} onChange={(event) => update('name', event.target.value)} placeholder="City or landmark" className={input} />
        </div>
        <div>
          <label htmlFor="stop-region-state" className={label}>Region / State</label>
          <input id="stop-region-state" value={draft.region} onChange={(event) => update('region', event.target.value)} placeholder="Region" className={input} />
        </div>
        <div>
          <label htmlFor="stop-duration-of-stay" className={label}>Duration of Stay</label>
          <input id="stop-duration-of-stay" value={draft.durationLabel} onChange={(event) => update('durationLabel', event.target.value)}
            placeholder="e.g. 2 Nights or 3 Hours" className={input} />
        </div>
        <div>
          <label htmlFor="stop-arrival" className={label}>Arrival</label>
          <input id="stop-arrival" type="datetime-local" required value={draft.arrivalAt} onChange={(event) => update('arrivalAt', event.target.value)} className={input + ' font-mono'} />
        </div>
        <div>
          <label htmlFor="stop-departure" className={label}>Departure</label>
          <input id="stop-departure" type="datetime-local" required value={draft.departureAt} onChange={(event) => update('departureAt', event.target.value)} className={input + ' font-mono'} />
        </div>
        {!editingStop && <>
          <div>
            <label htmlFor="stop-insert-position" className={label}>Insert Position</label>
            <select id="stop-insert-position" value={afterIndex} onChange={(event) => setAfterIndex(Number(event.target.value))} className={input}>
              {insertOptions.map((stop, index) => <option key={stop.id} value={index}>After {index + 1}. {stop.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="stop-travel-mode-to-stop" className={label}>Travel Mode to Stop</label>
            <select id="stop-travel-mode-to-stop" value={mode} onChange={({ target }) => {
              const option = MODE_OPTIONS.find(({ value }) => value === target.value);
              if (option) setMode(option.value);
            }} className={input}>
              {MODE_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </>}
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <label className="text-xs text-muted">Latitude (optional)
            <input type="number" step="any" min="-90" max="90" value={draft.latitude} onChange={(event) => update('latitude', event.target.value)} className={input + ' mt-1'} />
          </label>
          <label className="text-xs text-muted">Longitude (optional)
            <input type="number" step="any" min="-180" max="180" value={draft.longitude} onChange={(event) => update('longitude', event.target.value)} className={input + ' mt-1'} />
          </label>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="stop-journal-notes" className={label}>Journal Notes</label>
          <input id="stop-journal-notes" value={draft.notes} onChange={(event) => update('notes', event.target.value)}
            placeholder="Planned sights, reservations, or meeting point" className={input} />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={!canEdit || saving} className="w-full">{editingStop ? 'Save Changes' : 'Add Stop to Route'}</Button>
        </div>
        {error && <p role="alert" className="text-sm text-terracotta-ink sm:col-span-3">{error}</p>}
      </form>
    </Card>
  );
}
