import { localDateTime } from './dates.ts';
import type { RouteStop } from '../types/trip';

export type StopDraftFields = Pick<RouteStop, 'name' | 'region' | 'durationLabel' | 'arrivalAt' | 'departureAt' | 'notes'> & {
  latitude: string;
  longitude: string;
};

const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;

export function parseStopDraft(fields: StopDraftFields, original?: RouteStop) {
  const name = fields.name.trim();
  const arrivalAt = preserveInstant(fields.arrivalAt, original?.arrivalAt);
  const departureAt = preserveInstant(fields.departureAt, original?.departureAt);
  const arrival = Date.parse(arrivalAt);
  const departure = Date.parse(departureAt);
  if (!name || !Number.isFinite(arrival) || !Number.isFinite(departure) || departure < arrival) {
    return { ok: false, message: 'Enter a stop name and departure on or after arrival.' } as const;
  }

  const latitude = fields.latitude.trim();
  const longitude = fields.longitude.trim();
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (Boolean(latitude) !== Boolean(longitude) || !Number.isFinite(lat) || !Number.isFinite(lng)
      || Math.abs(lat) > MAX_LATITUDE || Math.abs(lng) > MAX_LONGITUDE) {
    return { ok: false, message: 'Enter both coordinates, using latitude −90 to 90 and longitude −180 to 180.' } as const;
  }

  return {
    ok: true,
    fields: {
      name, arrivalAt, departureAt, lat, lng,
      region: fields.region.trim() || original?.region || 'Route Stop',
      durationLabel: fields.durationLabel.trim() || 'Stopover',
      notes: original ? fields.notes.trim() : fields.notes.trim() || 'Added to itinerary.',
    },
  } as const;
}

function preserveInstant(input: string, original?: string) {
  return original && localDateTime(original) === input ? original : input;
}
