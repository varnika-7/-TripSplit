import React from 'react';
import type { Session } from '@supabase/supabase-js';
import { fetchProfileName, profileFromUser, saveProfileName, signOutUser, subscribeAuthState } from './services/authService';
import {
  manageTrip, createTripInSupabase, deleteTripExpense, fetchMyTrips, joinTripInSupabase,
  recordTripPayment, saveTripExpense, saveTripRoute, saveTripSettings, setMemberStatusInSupabase, setTripStatusInSupabase,
  subscribeToTrips, updateMemberRoleInSupabase,
} from './services/tripService';
import { cachedTrips, cacheTrips, clearTripCache, forgetCachedTrip, listPending } from './services/offlineStore';
import { useOfflineExpenses } from './services/useOfflineExpenses';
import { errorMessage, isConnectionError } from './services/syncExpenses';
import { Button } from './components/ui/Primitives';
import { computeExpenseSharesMinor } from './domain/splitting';
import { SAMPLE_TRIPS } from './data/sampleTrip';
import type {
  CurrencyCode,
  Expense,
  RouteLeg,
  RouteStop,
  Trip,
  TripMember,
} from './types/trip';
import {
  WorkspaceShell,
  type WorkspaceTab,
} from './components/layout/WorkspaceShell';
import { LandingPage } from './features/landing/LandingPage';
import { TripManagement } from './features/trips/TripManagement';

const AuthScreens = React.lazy(() => import('./features/auth/AuthScreens').then(({ AuthScreens }) => ({ default: AuthScreens })));
const MyTripsPage = React.lazy(() => import('./features/trips/MyTripsPage').then(({ MyTripsPage }) => ({ default: MyTripsPage })));
const ExpensesTab = React.lazy(() => import('./features/expenses/ExpensesTab').then(({ ExpensesTab }) => ({ default: ExpensesTab })));
const ItineraryTab = React.lazy(() => import('./features/itinerary/ItineraryTab').then(({ ItineraryTab }) => ({ default: ItineraryTab })));
const MembersTab = React.lazy(() => import('./features/members/MembersTab').then(({ MembersTab }) => ({ default: MembersTab })));
const OverviewTab = React.lazy(() => import('./features/dashboard/OverviewTab').then(({ OverviewTab }) => ({ default: OverviewTab })));
const SettlementTab = React.lazy(() => import('./features/settlement/SettlementTab').then(({ SettlementTab }) => ({ default: SettlementTab })));

const readInviteCode = () => new URLSearchParams(window.location.search).get('join')?.trim().toUpperCase() || '';

function readAuthCallbackError() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const code = hash.get('error_code') ?? query.get('error_code');
  if (!code) return '';
  return code === 'otp_expired'
    ? 'This confirmation link expired. Enter your email below to request another one.'
    : 'The confirmation link could not be completed. Sign in or request a new link.';
}

type AppScreen = 'landing' | 'login' | 'signup' | 'trips' | 'workspace';

export function App() {
  const [callbackError] = React.useState(readAuthCallbackError);
  const [screen, setScreen] = React.useState<AppScreen>(() => readInviteCode() || callbackError ? 'login' : 'landing');
  const [tripsIntent, setTripsIntent] = React.useState<'create' | 'join' | null>(
    readInviteCode() ? 'join' : null
  );
  const [trips, setTrips] = React.useState<Trip[]>(SAMPLE_TRIPS);
  const [selectedTripId, setSelectedTripId] = React.useState<string>(
    SAMPLE_TRIPS[0].id
  );
  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>('overview');

  const [session, setSession] = React.useState<Session | null>(null);
  const [shellUnavailable, setShellUnavailable] = React.useState(false);
  const [fromCache, setFromCache] = React.useState(false);
  const [demo, setDemo] = React.useState(false);
  const [savedTrips, setSavedTrips] = React.useState<{ userId: string; trips: Trip[] }>();
  const [error, setError] = React.useState('');
  const [managementNotice, setManagementNotice] = React.useState('');
  const userId = session?.user.id;
  const remote = Boolean(userId && !demo);
  const archive = remote ? (savedTrips?.userId === userId ? savedTrips?.trips ?? [] : []) : demo ? trips : [];
  const activeTrip = archive.find((trip) => trip.id === selectedTripId);
  const [profile, setProfile] = React.useState<{ userId: string; name: string }>();
  const profileName = profile && profile.userId === userId
    ? profile.name : session ? profileFromUser(session.user).fullName : undefined;
  const currentMember = activeTrip?.members.find((member) => member.userId === userId);
  const isOwner = !remote || Boolean(userId && activeTrip?.ownerId === userId);
  const archived = Boolean(activeTrip?.archivedAt);
  const canEdit = !archived && (!remote || (currentMember?.status === 'active' && activeTrip?.status !== 'completed'));
  const refreshSequence = React.useRef(0);
  const [saving, setSaving] = React.useState(false);
  const canManage = !archived && (!remote || Boolean(activeTrip?.members.some(
    (member) => member.userId === userId && member.role === 'admin' && member.status === 'active'
  )));
  const archiveOpen = screen === 'trips';

  React.useEffect(() => subscribeAuthState(setSession), []);
  React.useEffect(() => {
    const onError = () => setShellUnavailable(true);
    window.addEventListener('tripsplit-offline-shell-unavailable', onError);
    return () => window.removeEventListener('tripsplit-offline-shell-unavailable', onError);
  }, []);

  React.useEffect(() => {
    if (!userId) return;
    let active = true;
    void fetchProfileName(userId).then((name) => {
      if (active) setProfile({ userId, name });
    }).catch(() => { /* Fall back to the name from the auth session. */ });
    return () => { active = false; };
  }, [userId]);

  const refreshTrips = React.useCallback(async () => {
    if (!userId || demo) return;
    const sequence = ++refreshSequence.current;
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const result = await fetchMyTrips(userId);
      if (sequence === refreshSequence.current) {
        setSavedTrips({ userId, trips: result });
        setFromCache(false);
        setError('');
        void cacheTrips(userId, result).catch(() => {});
      }
    } catch (err) {
      if (sequence !== refreshSequence.current) return;
      if (!navigator.onLine || isConnectionError(err)) {
        const stored = await cachedTrips(userId).catch(() => []);
        if (sequence !== refreshSequence.current) return;
        if (stored.length) {
          setSavedTrips({ userId, trips: stored });
          setFromCache(true);
          setError('');
          return;
        }
      }
      setError(errorMessage(err));
    }
  }, [userId, demo]);

  const offline = useOfflineExpenses(remote ? userId : undefined, refreshTrips);
  const connected = !remote || (offline.online && !fromCache);
  React.useEffect(() => {
    if (!remote) return;
    void refreshTrips();
    const refresh = () => { void refreshTrips(); };
    const stop = subscribeToTrips(refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      ++refreshSequence.current;
      stop();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [refreshTrips, remote]);

  React.useEffect(() => {
    if (userId && !demo && (screen === 'login' || screen === 'signup')) setScreen('trips');
  }, [userId, demo, screen]);

  const openArchive = (action: 'create' | 'join' | null, useDemo = false) => {
    const inviteAction = readInviteCode() ? 'join' : null;
    setError('');
    setTripsIntent(action ?? inviteAction);
    setDemo(useDemo);
    setScreen(useDemo || userId ? 'trips' : 'login');
  };

  const openTrip = (id: string, tab: WorkspaceTab = 'overview') => {
    setSelectedTripId(id);
    setActiveTab(tab);
    setScreen('workspace');
  };

  const signOut = async () => {
    try {
      await signOutUser();
      if (userId) void clearTripCache(userId).catch(() => {});
      setSession(null);
      ++refreshSequence.current;
      setSavedTrips(undefined);
      setManagementNotice('');
      setError('');
      setScreen('landing');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const saveTripChange = async (operation: () => Promise<void>) => {
    if (!userId || !canManage || saving) return;
    setSaving(true);
    setError('');
    try {
      await operation();
      await refreshTrips();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateActiveTrip = (updater: (trip: Trip) => Trip) => {
    if (!demo) return;
    setTrips((prev) =>
      prev.map((t) => (t.id === selectedTripId ? updater(t) : t))
    );
  };

  const handleCreateTrip = async (input: {
    name: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    baseCurrency: CurrencyCode;
    adminName: string;
  }) => {
    if (userId && remote) {
      const { tripId } = await createTripInSupabase(input);
      await refreshTrips();
      openTrip(tripId);
      return;
    }
    if (!demo) throw new Error('Sign in to create a trip.');
    const codePrefix = input.destination
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, 'X');
    const code = `${codePrefix}-${String(Math.floor(100 + Math.random() * 900))}`;
    const adminId = `m-${Date.now()}`;
    const initials = input.adminName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');

    const newTrip: Trip = {
      id: `trip-${Date.now()}`,
      name: input.name,
      origin: input.origin,
      destination: input.destination,
      startDate: input.startDate,
      endDate: input.endDate,
      baseCurrency: input.baseCurrency,
      inviteCode: code,
      status: 'upcoming',
      isSampleData: false,
      members: [
        {
          id: adminId,
          name: input.adminName,
          email: 'organiser@tripsplit.local',
          initials: initials || 'OR',
          accentColor: '#343F2E',
          role: 'admin',
          status: 'active',
          joinedAt: `${input.startDate}T08:00:00`,
          leftAt: null,
        },
      ],
      stops: [
        {
          id: `stop-origin-${Date.now()}`,
          orderIndex: 0,
          name: input.origin,
          region: 'Origin',
          arrivalAt: `${input.startDate}T08:00`,
          departureAt: `${input.startDate}T09:00`,
          durationLabel: 'Departure',
          notes: 'Starting point of the journey.',
          lat: 28.6139,
          lng: 77.209,
          isOrigin: true,
        },
        {
          id: `stop-dest-${Date.now() + 1}`,
          orderIndex: 1,
          name: input.destination,
          region: 'Destination',
          arrivalAt: `${input.endDate}T12:00`,
          departureAt: `${input.endDate}T18:00`,
          durationLabel: 'Arrival',
          notes: 'Final destination.',
          lat: 26.9124,
          lng: 75.7873,
          isDestination: true,
        },
      ],
      legs: [
        {
          id: `leg-${Date.now()}`,
          fromStopId: `stop-origin-${Date.now()}`,
          toStopId: `stop-dest-${Date.now() + 1}`,
          mode: 'train',
          estimatedDuration: 'TBD',
          distanceLabel: 'Main leg',
        },
      ],
      expenses: [],
    };
    // Ensure leg references exact stop IDs created above
    newTrip.legs[0].fromStopId = newTrip.stops[0].id;
    newTrip.legs[0].toStopId = newTrip.stops[1].id;

    setTrips((prev) => [newTrip, ...prev]);
    setSelectedTripId(newTrip.id);
    setActiveTab('overview');
    setScreen('workspace');
  };

  const handleJoinTripByCode = async (code: string, memberName: string) => {
    if (userId && remote) {
      const { tripId } = await joinTripInSupabase(code);
      await refreshTrips();
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState(window.history.state, '', url);
      openTrip(tripId, 'members');
      return null;
    }
    if (!demo) throw new Error('Sign in to join a trip.');
    const target = trips.find((t) => t.inviteCode.toUpperCase() === code);
    if (!target) {
      const availableCodes = trips.map((t) => t.inviteCode).join(', ');
      return `No trip found for pass code "${code}". Available passes: ${availableCodes}.`;
    }
    const initials = memberName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
    const newMember: TripMember = {
      id: `m-${Date.now()}`,
      name: memberName,
      email: `${memberName.toLowerCase().replace(/\s+/g, '.')}@tripsplit.local`,
      initials: initials || 'TR',
      accentColor: '#B96343',
      role: 'member',
      status: 'active',
      joinedAt: new Date().toISOString(),
      leftAt: null,
    };

    setTrips((prev) =>
      prev.map((t) =>
        t.id === target.id
          ? { ...t, members: [...t.members, newMember] }
          : t
      )
    );
    setSelectedTripId(target.id);
    setActiveTab('members');
    setScreen('workspace');
    return null;
  };

  if (screen === 'landing') {
    return (
      <LandingPage
        featuredTrip={SAMPLE_TRIPS[0]}
        isSignedIn={Boolean(session)}
        onCreateTrip={() => openArchive('create')}
        onJoinTrip={() => openArchive('join')}
        onOpenMyTrips={() => openArchive(null)}
        onOpenDemoArchive={() => openArchive(null, true)}
        onOpenLogin={() => openArchive(null)}
      />
    );
  }

  if (screen === 'login' || screen === 'signup' || (!session && !demo)) {
    return (
      <AuthScreens
        mode={screen === 'signup' ? 'signup' : 'login'}
        initialError={callbackError}
        onSwitchMode={(next) => setScreen(next)}
        onBackToLanding={() => setScreen('landing')}
        pendingJoinCode={readInviteCode()}
        onAuthSuccess={(nextSession) => {
          setSession(nextSession);
          setScreen('trips');
        }}
        onEnterDemoMode={() => openArchive(null, true)}
      />
    );
  }

  const successNotice = managementNotice ? (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-sage bg-paper p-3 text-sm text-olive">
      {managementNotice}
      <Button variant="ghost" onClick={() => setManagementNotice('')}>Dismiss</Button>
    </div>
  ) : null;
  const pendingNotice = remote && (!connected || offline.pending.length > 0 || offline.error || shellUnavailable) ? (
    <div role="status" className="mb-4 rounded-sm border border-hairline bg-paper p-3 text-sm text-olive">
      {!connected && <p>Offline ledger ? You can log new receipts for cached trips.</p>}
      {offline.pending.length > 0 && <p>{offline.pending.length} pending receipt{offline.pending.length === 1 ? '' : 's'}{offline.syncing ? ' ? syncing?' : ''}</p>}
      {offline.error && <p>{offline.error}</p>}
      {shellUnavailable && <p>Offline startup is unavailable on this device. Keep TripSplit open to log receipts without a connection.</p>}
      {offline.pending.filter((draft) => screen !== 'workspace' || draft.tripId !== activeTrip?.id || activeTab !== 'expenses').map((draft) => (
        <p key={draft.id} className="mt-1">
          <button type="button" className="underline" onClick={() => openTrip(draft.tripId, 'expenses')} disabled={!archive.some((trip) => trip.id === draft.tripId)}>
            {draft.tripName} ? {draft.expense.title}
          </button>
          {draft.error ? ' ? Needs attention: ' + draft.error : ''}
          {draft.error && archive.every((trip) => trip.id !== draft.tripId) && <Button variant="ghost" disabled={!offline.online || offline.syncing} onClick={() => void offline.retry(draft).catch((err: Error) => setError(err.message))}>Retry</Button>}
        </p>
      ))}
      {offline.online && offline.pending.some((draft) => !draft.error) && <Button variant="ghost" disabled={offline.syncing} onClick={() => void offline.sync()}>Sync Now</Button>}
    </div>
  ) : null;

  if (archiveOpen || !activeTrip) {
    return (
      <MyTripsPage
        trips={archive}
        notice={<>{successNotice}{pendingNotice}</>}
        canConnect={connected}
        initialAction={tripsIntent}
        initialJoinCode={readInviteCode()}
        profileName={remote ? profileName : undefined}
        onSaveProfile={remote && userId ? async (name) => {
          await saveProfileName(name);
          setProfile({ userId, name });
          await refreshTrips();
        } : undefined}
        onSelectTrip={openTrip}
        archiveError={error}
        onRefresh={remote ? refreshTrips : undefined}
        loading={remote && savedTrips?.userId !== userId && !error}
        onSignOut={remote ? signOut : undefined}
        onCreateTrip={handleCreateTrip}
        onJoinTripByCode={handleJoinTripByCode}
        onBackToLanding={() => setScreen('landing')}
      />
    );
  }

  return (
    <WorkspaceShell
      trip={activeTrip}
      isDemoMode={!remote}
      userEmail={remote ? session?.user.email ?? null : null}
      onSignOut={signOut}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onNavigateLanding={() => setScreen('landing')}
      onNavigateTrips={() => {
        setTripsIntent(null);
        setScreen('trips');
      }}
      onNavigateAuth={() => openArchive(null)}
    >
      {successNotice}
      {pendingNotice}
      {error && <p role="alert" className="mb-4 text-sm text-terracotta-ink">{error}</p>}
      <React.Suspense fallback={<p role="status" className="p-4 text-sm text-muted">Loading trip section…</p>}>
      {activeTab === 'overview' && (
        <OverviewTab
          trip={activeTrip}
          onNavigateTab={setActiveTab}
          settings={<TripManagement
            key={activeTrip.id}
            trip={activeTrip}
            isOwner={isOwner}
            memberId={currentMember?.id}
            connected={connected}
            pendingCount={offline.pending.filter((draft) => draft.tripId === activeTrip.id).length}
            onEdit={async (baseTrip, details) => {
              if (remote) {
                try { await saveTripSettings(baseTrip, details); }
                finally { await refreshTrips(); }
              } else {
                updateActiveTrip((trip) => ({
                  ...trip, ...details,
                  stops: trip.stops.map((stop) => stop.isOrigin ? { ...stop, name: details.origin }
                    : stop.isDestination ? { ...stop, name: details.destination } : stop),
                }));
              }
              setManagementNotice('Trip details updated.');
            }}
            onAct={async (baseTrip, action, memberId) => {
              if (remote) {
                if (userId && ['archive', 'leave', 'delete'].includes(action)) {
                  const drafts = await listPending(userId);
                  if (drafts.some((draft) => draft.tripId === baseTrip.id)) {
                    throw new Error('Sync the pending receipts on this device before continuing.');
                  }
                }
                try { await manageTrip(baseTrip, action, memberId); }
                finally { await refreshTrips(); }
                if ((action === 'delete' || action === 'leave') && userId) {
                  void forgetCachedTrip(userId, baseTrip.id).catch(() => {});
                  setSavedTrips((snapshot) => snapshot?.userId === userId
                    ? { userId, trips: snapshot.trips.filter((trip) => trip.id !== baseTrip.id) } : snapshot);
                }
              } else if (action === 'delete') {
                setTrips((entries) => entries.filter((trip) => trip.id !== baseTrip.id));
              } else {
                updateActiveTrip((trip) => ({ ...trip, archivedAt: action === 'archive' ? new Date().toISOString() : null }));
              }
              const messages = {
                archive: 'Trip archived.', restore: 'Trip restored.', transfer: 'Ownership transferred.',
                leave: 'You left the trip.', delete: 'Trip permanently deleted.',
              };
              setManagementNotice(messages[action]);
              if (action === 'delete' || action === 'leave') {
                setTripsIntent(null);
                setScreen('trips');
              }
            }}
          />}
        />
      )}
      {!canEdit && (activeTab === 'itinerary' || activeTab === 'expenses') && (
        <p className="mb-4 text-sm text-muted">
          {archived ? 'This trip is archived and read-only.' : activeTrip.status === 'completed' ? 'A Trip Admin can reopen this trip for editing.' : 'Only active trip members can make changes.'}
        </p>
      )}
      {activeTab === 'itinerary' && (
        <ItineraryTab
          key={activeTrip.id}
          trip={activeTrip}
          canEdit={Boolean(canEdit) && connected}
          canChangeEndpoints={isOwner}
          onUpdateRoute={async (stops: RouteStop[], legs: RouteLeg[], routeVersion) => {
            if (remote) {
              try {
                await saveTripRoute({ ...activeTrip, routeVersion }, stops, legs);
              } finally {
                await refreshTrips();
              }
            } else {
              updateActiveTrip((trip) => ({ ...trip, stops, legs, origin: stops[0].name, destination: stops[stops.length - 1].name }));
            }
          }}
        />
      )}
      {activeTab === 'expenses' && (
        <ExpensesTab
          key={activeTrip.id}
          trip={activeTrip}
          canEdit={Boolean(canEdit)}
          canOverride={canManage}
          canEditExisting={connected && !archived}
          pending={offline.pending.filter((draft) => draft.tripId === activeTrip.id)}
          syncing={offline.syncing}
          onRetryPending={offline.retry}
          onSaveExpense={async (expense: Expense) => {
            if (remote) {
              if (expense.version === undefined && userId) {
                try {
                  await offline.enqueue({ id: expense.id, userId, tripId: activeTrip.id, tripName: activeTrip.name, expense });
                } catch (err) {
                  if (!connected) throw err;
                  await saveTripExpense(activeTrip.id, expense, userId);
                  await refreshTrips();
                }
                return;
              }
              if (!connected) throw new Error('Reconnect to edit a synced receipt.');
              try {
                await saveTripExpense(activeTrip.id, expense);
              } finally {
                await refreshTrips();
              }
            } else {
              const saved = { ...expense, savedSharesMinor: computeExpenseSharesMinor(expense, activeTrip.members) };
              updateActiveTrip((trip) => ({
                ...trip,
                expenses: trip.expenses.some((entry) => entry.id === expense.id)
                  ? trip.expenses.map((entry) => entry.id === expense.id ? saved : entry)
                  : [...trip.expenses, saved],
              }));
            }
          }}
          onDeleteExpense={async (expense) => {
            if (remote) {
              try {
                await deleteTripExpense(activeTrip.id, expense);
              } finally {
                await refreshTrips();
              }
            } else {
              updateActiveTrip((trip) => ({ ...trip, expenses: trip.expenses.filter((entry) => entry.id !== expense.id) }));
            }
          }}
        />
      )}
      {activeTab === 'members' && (
        <MembersTab
          trip={activeTrip}
          allowManualAdd={!remote && !archived}
          canManage={canManage && !saving && connected}
          onAddMember={(member: TripMember) =>
            updateActiveTrip((t) => ({
              ...t,
              members: [...t.members, member],
            }))
          }
          onToggleMemberLeave={(memberId: string) => {
            if (remote) {
              const member = activeTrip.members.find((entry) => entry.id === memberId);
              if (member) void saveTripChange(() =>
                setMemberStatusInSupabase(activeTrip.id, memberId, member.status === 'active' ? 'left' : 'active')
              );
              return;
            }
            const now = new Date().toISOString();
            updateActiveTrip((t) => ({
              ...t,
              members: t.members.map((m) =>
                m.id === memberId
                  ? {
                      ...m,
                      status: m.status === 'active' ? 'left' : 'active',
                      leftAt: m.status === 'active' ? now : null,
                      inactiveWindows: m.leftAt
                        ? [...(m.inactiveWindows ?? []), { leftAt: m.leftAt, returnedAt: now }]
                        : m.inactiveWindows,
                    }
                  : m
              ),
            }))
          }}
          onToggleRole={(memberId: string) => {
            if (remote) {
              const member = activeTrip.members.find((entry) => entry.id === memberId);
              if (member) void saveTripChange(() =>
                updateMemberRoleInSupabase(activeTrip.id, memberId, member.role === 'admin' ? 'member' : 'admin')
              );
              return;
            }
            updateActiveTrip((t) => ({
              ...t,
              members: t.members.map((m) =>
                m.id === memberId
                  ? { ...m, role: m.role === 'admin' ? 'member' : 'admin' }
                  : m
              ),
            }))
          }}
        />
      )}
      {activeTab === 'settlement' && (
        <SettlementTab
          trip={activeTrip}
          memberId={currentMember?.id}
          canPay={connected && !archived}
          onRecordPayment={async (transfer, id, ledgerRevision) => {
            if (remote) {
              try { await recordTripPayment({ ...activeTrip, ledgerRevision }, transfer, id); }
              finally { await refreshTrips(); }
            } else {
              updateActiveTrip((trip) => ({
                ...trip,
                settlements: [...(trip.settlements ?? []), { ...transfer, id, paidAt: new Date().toISOString(), recordedBy: 'demo' }],
              }));
            }
          }}
          canManage={canManage && !saving && connected}
          onToggleTripComplete={() => {
            if (remote) {
              void saveTripChange(() =>
                setTripStatusInSupabase(activeTrip.id, activeTrip.status === 'completed' ? 'ongoing' : 'completed')
              );
              return;
            }
            updateActiveTrip((t) => ({
              ...t,
              status: t.status === 'completed' ? 'ongoing' : 'completed',
            }))
          }}
        />
      )}
      </React.Suspense>
    </WorkspaceShell>
  );
}

export default App;
