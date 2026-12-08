import { errorMessage } from '../../lib/errors';
import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Compass,
  Plus,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import type { CreateTripInput, CurrencyCode, Trip, TripStatus } from '../../types/trip';
import { localDateTime } from '../../domain/dates';
import { CURRENCIES, formatMinorCurrency, getCurrencySymbol } from '../../domain/money';
import {
  Button,
  Card,
  TravelStamp,
  Wordmark,
} from '../../components/ui/Primitives';

const STATUS_META: Record<
  TripStatus,
  { label: string; stampTone: 'olive' | 'terracotta' | 'sage' }
> = {
  upcoming: { label: 'Upcoming', stampTone: 'olive' },
  ongoing: { label: 'Ongoing', stampTone: 'terracotta' },
  completed: { label: 'Completed', stampTone: 'sage' },
};

export function MyTripsPage({
  trips,
  notice,
  canConnect = true,
  initialAction,
  initialJoinCode = '',
  profileName,
  onSaveProfile,
  archiveError,
  loading,
  onSignOut,
  onRefresh,
  onSelectTrip,
  onCreateTrip,
  onJoinTripByCode,
  onBackToLanding,
}: {
  trips: Trip[];
  notice?: React.ReactNode;
  canConnect?: boolean;
  initialAction?: 'create' | 'join' | null;
  initialJoinCode?: string;
  profileName?: string;
  onSaveProfile?: (name: string) => Promise<void>;
  archiveError?: string;
  loading?: boolean;
  onSignOut?: () => void;
  onRefresh?: () => void;
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: (input: CreateTripInput) => Promise<void>;
  onJoinTripByCode: (code: string, memberName: string) => Promise<string | null>;
  onBackToLanding: () => void;
}) {
  const [profileDraft, setProfileDraft] = React.useState<string | null>(null);
  const [profileError, setProfileError] = React.useState('');
  const [savingProfile, setSavingProfile] = React.useState(false);
  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onSaveProfile || !profileDraft?.trim() || savingProfile) return;
    setProfileError('');
    setSavingProfile(true);
    try {
      await onSaveProfile(profileDraft.trim());
      setProfileDraft(null);
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };
  const [archived, setArchived] = React.useState(false);
  const [filter, setFilter] = React.useState<'all' | TripStatus>('all');
  const [showCreate, setShowCreate] = React.useState(initialAction === 'create');
  const [showJoin, setShowJoin] = React.useState(initialAction === 'join');

  // Create form state
  const [name, setName] = React.useState('');
  const [origin, setOrigin] = React.useState('');
  const [destination, setDestination] = React.useState('');
  const [startDate, setStartDate] = React.useState(() => localDateTime(new Date()).slice(0, 10));
  const [endDate, setEndDate] = React.useState(startDate);
  const [currency, setCurrency] = React.useState<CurrencyCode>('INR');
  const [adminName, setAdminName] = React.useState('');

  // Join form state
  const [joinCode, setJoinCode] = React.useState(initialJoinCode);
  const [joinName, setJoinName] = React.useState('');
  const [joinError, setJoinError] = React.useState<string | null>(null);

  const [submitting, setSubmitting] = React.useState(false);
  const [createError, setCreateError] = React.useState('');

  const filteredTrips =
    trips.filter((trip) => Boolean(trip.archivedAt) === archived && (filter === 'all' || trip.status === filter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !name.trim() || !origin.trim() || !destination.trim()) return;
    if (endDate < startDate) {
      setCreateError('End date must be on or after the start date.');
      return;
    }
    setCreateError('');
    setSubmitting(true);
    try {
      await onCreateTrip({
        name: name.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        baseCurrency: currency,
        adminName: profileName ?? (adminName.trim() || 'Trip Organiser'),
      });
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !joinCode.trim()) return;
    setJoinError(null);
    setSubmitting(true);
    try {
      const err = await onJoinTripByCode(
        joinCode.trim().toUpperCase(),
        profileName ?? (joinName.trim() || 'New Traveller')
      );
      setJoinError(err);
    } catch (err) {
      setJoinError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-parchment paper-grain text-olive">
      {/* Header */}
      <header className="border-b border-hairline bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted hover:text-olive"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Cover
            </button>
            <Wordmark />
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              aria-expanded={showJoin}
              aria-controls={showJoin ? 'join-trip-form' : undefined}
              onClick={() => {
                setShowJoin((v) => !v);
                setShowCreate(false);
              }}
              className="px-3 py-1.5 text-xs"
            >
              <Ticket className="h-3.5 w-3.5" />
              Join with Code
            </Button>
            <Button
              variant="terracotta"
              aria-expanded={showCreate}
              aria-controls={showCreate ? 'create-trip-form' : undefined}
              onClick={() => {
                setShowCreate((v) => !v);
                setShowJoin(false);
              }}
              className="px-3.5 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Trip
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        {notice}
        {/* Editorial Title + Filter Tabs */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
              Personal Travel Archive
            </div>
            <h1 className="mt-1 font-display text-3xl font-semibold text-olive sm:text-4xl">
              My Travel Passes
            </h1>
          </div>

          <div role="group" aria-label="Filter by trip status" className="flex flex-wrap items-center gap-1.5">
            {(['all', 'ongoing', 'upcoming', 'completed'] as const).map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={filter === status}
                  onClick={() => setFilter(status)}
                  className={`rounded-sm border px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition ${
                    filter === status
                      ? 'border-olive bg-olive text-paper'
                      : 'border-hairline bg-paper text-muted hover:text-olive'
                  }`}
                >
                  {status}
                </button>
              )
            )}
          </div>
        </div>

        <div role="group" className="flex flex-wrap gap-2" aria-label="Trip sections">
          <Button variant={archived ? 'outline' : 'primary'} aria-pressed={!archived} onClick={() => { setArchived(false); setFilter('all'); }}>Active Trips</Button>
          <Button variant={archived ? 'primary' : 'outline'} aria-pressed={archived} onClick={() => { setArchived(true); setFilter('all'); }}>Archived Trips</Button>
        </div>

        {/* Join Trip Drawer */}
        {showJoin && (
          <Card className="p-5">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h2 className="font-display text-lg font-semibold text-olive">
                Join an Existing Trip
              </h2>
              <button
                type="button"
                aria-label="Close join trip form"
                onClick={() => setShowJoin(false)}
                className="text-muted hover:text-olive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              id="join-trip-form"
              onSubmit={handleJoin}
              className="mt-4 grid gap-4 sm:grid-cols-3 sm:items-end"
            >
              <div>
                <label htmlFor="archive-invite-pass-code" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Invite Pass Code
                </label>
                <input id="archive-invite-pass-code"
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. RAJ-2026"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-your-name" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Your Name
                </label>
                <input id="archive-your-name"
                  type="text"
                  required
                  readOnly={Boolean(profileName)}
                  value={profileName ?? joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Traveller name"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <Button type="submit" disabled={submitting || !canConnect} variant="primary" className="w-full">
                Redeem Pass &amp; Join
              </Button>
            </form>
            {joinError && (
              <p className="mt-3 font-mono text-xs text-terracotta-ink">
                {joinError}
              </p>
            )}
          </Card>
        )}

        {/* Create Trip Drawer */}
        {showCreate && (
          <Card className="p-6">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h2 className="font-display text-lg font-semibold text-olive">
                Issue a New Travel Pass
              </h2>
              <button
                type="button"
                aria-label="Close create trip form"
                onClick={() => setShowCreate(false)}
                className="text-muted hover:text-olive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form id="create-trip-form" onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="archive-trip-title" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Trip Title
                </label>
                <input id="archive-trip-title"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Malabar Backwaters & Hills"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-organiser-name" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Organiser Name
                </label>
                <input id="archive-organiser-name"
                  type="text"
                  required
                  readOnly={Boolean(profileName)}
                  value={profileName ?? adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Your name (Admin)"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-origin" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Origin
                </label>
                <input id="archive-origin"
                  type="text"
                  required
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="Starting city"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-destination" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Destination
                </label>
                <input id="archive-destination"
                  type="text"
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Final destination"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-currency" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Currency
                </label>
                <select id="archive-currency"
                  value={currency}
                  onChange={({ target }) => {
                    const code = CURRENCIES.find((value) => value === target.value);
                    if (code) setCurrency(code);
                  }}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-sm text-olive outline-none focus:border-olive"
                >
                  {CURRENCIES.map((code) => <option key={code} value={code}>{code} ({getCurrencySymbol(code)})</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="archive-start-date" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  Start Date
                </label>
                <input id="archive-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (e.target.value > endDate) setEndDate(e.target.value);
                  }}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div>
                <label htmlFor="archive-end-date" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                  End Date
                </label>
                <input id="archive-end-date"
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-sm text-olive outline-none focus:border-olive"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={submitting || !canConnect} variant="terracotta" className="w-full">
                  Create &amp; Open Pass
                </Button>
              </div>
            </form>
          </Card>
        )}

        {createError && showCreate && <p role="alert" className="text-sm text-terracotta-ink">{createError}</p>}
        {archiveError && <div role="alert" className="text-sm text-terracotta-ink">{archiveError} {onRefresh && <Button variant="ghost" onClick={onRefresh}>Retry</Button>}</div>}
        {onSaveProfile && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => { setProfileError(''); setProfileDraft(profileName ?? ''); }}>Edit Profile</Button>
            {onSignOut && <Button variant="ghost" onClick={onSignOut}>Sign Out</Button>}
          </div>
        )}
        {profileDraft !== null && (
          <Card className="p-4">
            <form onSubmit={submitProfile} className="flex flex-wrap items-end gap-3">
              <label className="flex-1 text-xs text-muted">
                Display name
                <input required maxLength={100} value={profileDraft} onChange={(e) => setProfileDraft(e.target.value)}
                  className="mt-1 block w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2" />
              </label>
              <Button variant="outline" disabled={savingProfile} onClick={() => setProfileDraft(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingProfile || !canConnect}>{savingProfile ? 'Saving?' : 'Save Profile'}</Button>
            </form>
            {profileError && <p role="alert" className="mt-2 text-sm text-terracotta-ink">{profileError}</p>}
          </Card>
        )}
        {/* Collectible Postcard / Travel Pass Grid */}
        {loading ? (
          <p role="status" className="text-sm text-muted">Loading travel passes?</p>
        ) : archiveError && trips.length === 0 ? null : filteredTrips.length === 0 ? (
          <Card className="p-10 text-center">
            <Compass className="mx-auto h-7 w-7 text-muted" />
            <h2 className="mt-3 font-display text-lg font-semibold text-olive">
              {archived ? 'No archived trips in this filter' : 'No active trips in this filter'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {archived ? 'Archived journeys will appear here.' : 'Switch filters above or issue a new trip pass.'}
            </p>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredTrips.map((trip) => {
              const totalMinor = trip.expenses.reduce(
                (sum, e) => sum + e.amountMinor,
                0
              );
              const meta = STATUS_META[trip.status];
              return (
                <article
                  key={trip.id}
                  className="flex flex-col justify-between overflow-hidden rounded-md border border-hairline bg-paper shadow-paper transition-colors hover:border-olive/50"
                >
                  {/* Pass Header */}
                  <div>
                    <div className="flex items-center justify-between border-b border-hairline bg-parchment/60 px-5 py-3">
                      <span className="font-mono text-[11px] font-medium text-muted">
                        PASS · {trip.inviteCode}
                      </span>
                      <TravelStamp
                        label={meta.label}
                        tone={meta.stampTone}
                        className="px-2 py-0.5"
                      />
                    </div>

                    <div className="p-5 space-y-4">
                      <div>
                        <h2 className="font-display text-xl font-semibold leading-snug text-olive">
                          {trip.name}
                        </h2>
                        <p className="mt-1 font-mono text-xs text-muted">
                          {trip.origin} → {trip.destination}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          <Calendar className="h-3.5 w-3.5 text-sage" />
                          {trip.startDate} to {trip.endDate}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-sage" />
                          {trip.members.length} travellers
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Perforated Footer */}
                  <div>
                    <div className="ticket-perforation" />
                    <div className="flex items-center justify-between px-5 py-3.5">
                      <div>
                        <div className="font-mono text-[10px] uppercase text-muted">
                          Ledger Total
                        </div>
                        <div className="font-mono text-sm font-semibold tabular-nums text-olive">
                          {formatMinorCurrency(totalMinor, trip.baseCurrency)}
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => onSelectTrip(trip.id)}
                        className="px-3 py-1.5 text-xs"
                      >
                        Open Journal
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
