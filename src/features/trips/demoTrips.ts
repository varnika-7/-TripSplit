import { travellerInitials } from '../../domain/travellers.ts';
import type { CreateTripInput, RouteStop, Trip, TripMember } from '../../types/trip';

export function createDemoTraveller(name: string, joinedAt: string, role: TripMember['role'] = 'member'): TripMember {
  return {
    id: crypto.randomUUID(),
    name,
    email: role === 'admin' ? 'organiser@tripsplit.local' : `${name.toLowerCase().replace(/\s+/g, '.')}@tripsplit.local`,
    initials: travellerInitials(name, role === 'admin' ? 'OR' : 'TR'),
    accentColor: role === 'admin' ? '#343F2E' : '#B96343',
    role,
    status: 'active',
    joinedAt,
    leftAt: null,
  };
}

export function createDemoTrip({ adminName, ...details }: CreateTripInput): Trip {
  const { startDate, endDate } = details;
  const origin: RouteStop = {
    id: crypto.randomUUID(), orderIndex: 0, name: details.origin,
    region: 'Origin', arrivalAt: `${startDate}T08:00`, departureAt: `${startDate}T09:00`,
    durationLabel: 'Departure', notes: 'Starting point of the journey.', lat: 0, lng: 0, isOrigin: true,
  };
  const destination: RouteStop = {
    id: crypto.randomUUID(), orderIndex: 1, name: details.destination,
    region: 'Destination', arrivalAt: `${endDate}T12:00`, departureAt: `${endDate}T18:00`,
    durationLabel: 'Arrival', notes: 'Final destination.', lat: 0, lng: 0, isDestination: true,
  };
  const prefix = details.destination.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');

  return {
    ...details,
    id: crypto.randomUUID(),
    inviteCode: `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    status: 'upcoming',
    isSampleData: false,
    members: [createDemoTraveller(adminName, origin.arrivalAt, 'admin')],
    stops: [origin, destination],
    legs: [{
      id: crypto.randomUUID(), fromStopId: origin.id, toStopId: destination.id,
      mode: 'train', estimatedDuration: 'TBD', distanceLabel: 'Main leg',
    }],
    expenses: [],
  };
}

export function toggleDemoParticipation(member: TripMember, now: string): TripMember {
  if (member.status === 'active') return { ...member, status: 'left', leftAt: now };
  const inactiveWindows = member.leftAt
    ? [...(member.inactiveWindows ?? []), { leftAt: member.leftAt, returnedAt: now }]
    : member.inactiveWindows;
  return { ...member, status: 'active', leftAt: null, inactiveWindows };
}
