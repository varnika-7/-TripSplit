import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { RouteLeg, RouteStop, TravelMode, Trip } from '../../types/trip';
import { errorMessage } from '../../lib/errors';
import { MODE_OPTIONS } from './travelModes';
import { StopEditor, type StopEditorTarget } from './StopEditor';
import { moveStop, removeStopById } from '../../domain/route';
import { Badge, Button, Card } from '../../components/ui/Primitives';

const RouteMapPanel = React.lazy(() => import('./RouteMapPanel'));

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
  const [editor, setEditor] = React.useState<StopEditorTarget>();
  const formTrigger = React.useRef<HTMLElement>();
  const heading = React.useRef<HTMLHeadingElement>(null);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const legsByOrigin = React.useMemo(() => new Map(trip.legs.map((leg) => [leg.fromStopId, leg])), [trip.legs]);

  React.useEffect(() => {
    if (editor || !formTrigger.current) return;
    const trigger = formTrigger.current;
    formTrigger.current = undefined;
    if (trigger.isConnected && !trigger.matches(':disabled')) trigger.focus();
    else heading.current?.focus();
  }, [editor]);

  const saveRoute = async (stops: RouteStop[], legs: RouteLeg[], version = trip.routeVersion) => {
    if (saving || !canEdit) return false;
    setSaving(true);
    setError('');
    try {
      await onUpdateRoute(stops, legs, version);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  function openEditor(target: StopEditorTarget) {
    if (!editor && document.activeElement instanceof HTMLElement) formTrigger.current = document.activeElement;
    setError('');
    setEditor(target);
  }
  const openInsertForm = (afterIndex: number) => openEditor({ kind: 'insert', afterIndex, version: trip.routeVersion });
  const openEditForm = (stop: RouteStop) => openEditor({ kind: 'edit', stop, version: trip.routeVersion });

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
          <h1 ref={heading} tabIndex={-1} className="mt-1 font-display text-2xl font-semibold text-olive sm:text-3xl">
            Itinerary &amp; Travel Modes
          </h1>
        </div>
        <Button
          variant="terracotta"
          disabled={!canEdit || saving}
          aria-expanded={Boolean(editor)}
          aria-controls={editor ? "stop-editor" : undefined}
          onClick={() => openInsertForm(Math.max(0, trip.stops.length - 2))}
          className="text-xs"
        >
          <Plus className="h-4 w-4" />
          Insert Stop
        </Button>
      </div>

      {editor && <StopEditor key={editor.kind === 'edit' ? editor.stop.id : 'insert-' + editor.afterIndex}
        target={editor} trip={trip} canEdit={canEdit} saving={saving} canChangeEndpoints={canChangeEndpoints}
        onSave={saveRoute} onClose={() => setEditor(undefined)} />}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Journal Entries Timeline */}
        <div className="space-y-3 lg:col-span-7">
          {trip.stops.map((stop, idx) => {
            const nextLeg = legsByOrigin.get(stop.id);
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
                        aria-label={'Move ' + stop.name + ' earlier'}
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(stop.id, 'down')}
                        disabled={!canEdit || saving || idx === trip.stops.length - 1 || (!canChangeEndpoints && (idx === trip.stops.length - 2 || Boolean(stop.isOrigin)))}
                        aria-label={'Move ' + stop.name + ' later'}
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit || saving}
                        onClick={() => openEditForm(stop)}
                        aria-label={'Edit ' + stop.name}
                        className="rounded-sm border border-hairline p-1.5 text-muted hover:text-olive"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {trip.stops.length > 2 && (
                        <button
                          type="button"
                          disabled={!canEdit || saving}
                          onClick={() => handleDelete(stop.id)}
                          aria-label={'Remove ' + stop.name}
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
                        aria-label={'Travel mode from ' + stop.name + ' to ' + trip.stops[idx + 1]?.name}
                        disabled={!canEdit || saving}
                        value={nextLeg.mode}
                        onChange={({ target }) => {
                          const option = MODE_OPTIONS.find(({ value }) => value === target.value);
                          if (option) handleLegModeChange(nextLeg.id, option.value);
                        }}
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
            {trip.stops.some((stop) => stop.lat !== 0 || stop.lng !== 0) ? (
              <React.Suspense fallback={<p role="status" className="text-sm text-muted">Loading route map…</p>}>
                <RouteMapPanel stops={trip.stops} />
              </React.Suspense>
            ) : <p className="text-sm text-muted">Add coordinates to show stops on the map.</p>}
            <details className="text-sm text-olive">
              <summary className="cursor-pointer py-2 underline underline-offset-4">View route as text</summary>
              <ol className="list-decimal space-y-2 pl-5">
                {trip.stops.map((stop, index) => {
                  const next = trip.stops[index + 1];
                  const leg = next && legsByOrigin.get(stop.id);
                  return <li key={stop.id}>
                    <strong>{stop.name}</strong> {stop.region && <span>({stop.region})</span>}
                    {leg && <span className="block text-muted">{MODE_OPTIONS.find(({ value }) => value === leg.mode)?.label} to {next.name}</span>}
                  </li>;
                })}
              </ol>
            </details>
          </Card>
        </div>
      </div>
    </div>
  );
}
