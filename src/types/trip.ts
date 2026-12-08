export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'left';

export type TripStatus = 'upcoming' | 'ongoing' | 'completed';

export type TravelMode =
  | 'car_cab'
  | 'bus'
  | 'train'
  | 'flight'
  | 'bike_two_wheeler'
  | 'walking';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact' | 'percentage';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface TripMember {
  id: string;
  userId?: string;
  name: string;
  email: string;
  initials: string;
  accentColor: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
  leftAt: string | null;
  inactiveWindows?: { leftAt: string; returnedAt: string }[];
}

export interface RouteStop {
  id: string;
  orderIndex: number;
  name: string;
  region: string;
  arrivalAt: string;
  departureAt: string;
  durationLabel: string;
  notes: string;
  lat: number;
  lng: number;
  isOrigin?: boolean;
  isDestination?: boolean;
}

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode: TravelMode;
  estimatedDuration: string;
  distanceLabel: string;
  notes?: string;
}

export interface Expense {
  version?: number;
  savedSharesMinor?: Record<string, number>;
  id: string;
  title: string;
  amountMinor: number;
  category: ExpenseCategory;
  occurredAt: string;
  occurredOn?: string;
  dayNumber: number;
  paidByMemberId: string;
  splitType: SplitType;
  isFixedCost: boolean;
  participantIds: string[];
  percentageBasisPoints?: Record<string, number>;
  exactSharesMinor?: Record<string, number>;
  adminOverrideIds?: string[];
  notes?: string;
}

export interface Trip {
  ownerId?: string;
  description?: string;
  archivedAt?: string | null;
  routeVersion?: number;
  ledgerRevision?: number;
  version?: number;
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  inviteCode: string;
  status: TripStatus;
  isSampleData: boolean;
  members: TripMember[];
  stops: RouteStop[];
  legs: RouteLeg[];
  expenses: Expense[];
  settlements?: SettlementPayment[];
}

export interface MemberBalance {
  memberId: string;
  paidMinor: number;
  consumedMinor: number;
  netMinor: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
}

export interface SettlementPayment extends SettlementTransfer {
  id: string;
  paidAt: string;
  recordedBy: string;
}

export type TripDetails = Pick<Trip, 'name' | 'origin' | 'destination' | 'description' | 'startDate' | 'endDate' | 'baseCurrency'>;
export type CreateTripInput = Omit<TripDetails, 'description'> & { adminName: string };
