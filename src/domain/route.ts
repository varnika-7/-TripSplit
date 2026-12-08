import type { RouteLeg, RouteStop, TravelMode } from '../types/trip';

/**
 * Re-indexes stop orderIndex values and marks origin/destination cleanly,
 * while reconciling consecutive legs so every pair of adjacent stops has a leg.
 */
export function normalizeRoute(
  stops: RouteStop[],
  existingLegs: RouteLeg[],
  defaultMode: TravelMode = 'car_cab'
): { stops: RouteStop[]; legs: RouteLeg[] } {
  const ordered = stops.map((stop, idx) => ({
    ...stop,
    orderIndex: idx,
    isOrigin: idx === 0,
    isDestination: stops.length > 1 && idx === stops.length - 1,
  }));

  const legByPair = new Map(
    existingLegs.map((leg) => [`${leg.fromStopId}->${leg.toStopId}`, leg])
  );

  const legs: RouteLeg[] = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const from = ordered[i];
    const to = ordered[i + 1];
    const key = `${from.id}->${to.id}`;
    const existing = legByPair.get(key);
    legs.push(
      existing ?? {
        id: `leg-${from.id}-${to.id}`,
        fromStopId: from.id,
        toStopId: to.id,
        mode: defaultMode,
        estimatedDuration: 'TBD',
        distanceLabel: 'Custom leg',
      }
    );
  }

  return { stops: ordered, legs };
}

export function insertStopAt(
  stops: RouteStop[],
  legs: RouteLeg[],
  newStop: Omit<RouteStop, 'orderIndex'>,
  insertIndex: number,
  incomingMode: TravelMode = 'car_cab'
): { stops: RouteStop[]; legs: RouteLeg[] } {
  const clamped = Math.max(0, Math.min(insertIndex, stops.length));
  const nextStops = [...stops];
  nextStops.splice(clamped, 0, { ...newStop, orderIndex: clamped });
  return normalizeRoute(nextStops, legs, incomingMode);
}

export function moveStop(
  stops: RouteStop[],
  legs: RouteLeg[],
  stopId: string,
  direction: 'up' | 'down'
): { stops: RouteStop[]; legs: RouteLeg[] } {
  const idx = stops.findIndex((s) => s.id === stopId);
  if (idx === -1) return { stops, legs };
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= stops.length) return { stops, legs };

  const copy = [...stops];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  return normalizeRoute(copy, legs);
}

export function removeStopById(
  stops: RouteStop[],
  legs: RouteLeg[],
  stopId: string
): { stops: RouteStop[]; legs: RouteLeg[] } {
  const filtered = stops.filter((s) => s.id !== stopId);
  return normalizeRoute(filtered, legs);
}
