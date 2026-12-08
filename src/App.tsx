import { lazy, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { WorkspaceTab } from './components/layout/WorkspaceShell';
import { Button } from './components/ui/Primitives';
import { SAMPLE_TRIPS } from './data/sampleTrip';
import { LandingPage } from './features/landing/LandingPage';
import { createDemoTraveller, createDemoTrip } from './features/trips/demoTrips';
import { OFFLINE_SHELL_FAILURE, OfflineNotice } from './features/trips/OfflineNotice';
import { useTripArchive } from './features/trips/useTripArchive';
import { errorMessage } from './lib/errors';
import { fetchProfileName, sessionDisplayName, saveProfileName, signOutUser, subscribeAuthState } from './services/authService';
import { clearTripCache } from './services/offlineStore';
import { createTripInSupabase, joinTripInSupabase } from './services/tripService';
import { useOfflineExpenses } from './services/useOfflineExpenses';
import type { CreateTripInput, Trip } from './types/trip';

const AuthScreens = lazy(() => import('./features/auth/AuthScreens').then(({ AuthScreens }) => ({ default: AuthScreens })));
const MyTripsPage = lazy(() => import('./features/trips/MyTripsPage').then(({ MyTripsPage }) => ({ default: MyTripsPage })));
const TripWorkspace = lazy(() => import('./features/trips/TripWorkspace').then(({ TripWorkspace }) => ({ default: TripWorkspace })));
const [featuredTrip] = SAMPLE_TRIPS;
const NO_TRIPS: Trip[] = [];

type ArchiveIntent = 'create' | 'join' | null;
type Screen =
  | { name: 'landing' | 'login' | 'signup' }
  | { name: 'trips'; intent: ArchiveIntent }
  | { name: 'workspace'; tripId: string; tab: WorkspaceTab };

function inviteCodeFromUrl() {
  return new URLSearchParams(window.location.search).get('join')?.trim().toUpperCase() ?? '';
}

function authCallbackError() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const code = hash.get('error_code') ?? query.get('error_code');
  if (!code) return '';
  return code === 'otp_expired'
    ? 'This confirmation link expired. Enter your email below to request another one.'
    : 'The confirmation link could not be completed. Sign in or request a new link.';
}

export function App() {
  const [callbackError] = useState(authCallbackError);
  const [screen, setScreen] = useState<Screen>(() => ({ name: inviteCodeFromUrl() || callbackError ? 'login' : 'landing' }));
  const [archiveIntent, setArchiveIntent] = useState<ArchiveIntent>(() => inviteCodeFromUrl() ? 'join' : null);
  const [session, setSession] = useState<Session | null>(null);
  const [demo, setDemo] = useState(false);
  const [demoTrips, setDemoTrips] = useState<Trip[]>(SAMPLE_TRIPS);
  const [error, setError] = useState('');
  const [managementNotice, setManagementNotice] = useState('');
  const [shellUnavailable, setShellUnavailable] = useState(false);
  const [profile, setProfile] = useState<{ userId: string; name: string }>();
  const userId = session?.user.id;
  const cloudUser = demo ? undefined : userId;
  const cloud = useTripArchive(cloudUser);
  const offline = useOfflineExpenses(cloudUser, cloud.refresh);
  const trips = demo ? demoTrips : cloudUser ? cloud.trips : NO_TRIPS;
  const connected = !cloudUser || (offline.online && !cloud.fromCache);
  const profileName = profile?.userId === userId && profile ? profile.name : session && sessionDisplayName(session.user);

  useEffect(() => subscribeAuthState(setSession), []);
  useEffect(() => {
    const markUnavailable = () => setShellUnavailable(true);
    window.addEventListener(OFFLINE_SHELL_FAILURE, markUnavailable);
    return () => window.removeEventListener(OFFLINE_SHELL_FAILURE, markUnavailable);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void fetchProfileName(userId).then((name) => {
      if (current) setProfile({ userId, name });
    }).catch(() => { /* The session name stays available. */ });
    return () => { current = false; };
  }, [userId]);

  const showArchive = (intent: ArchiveIntent = null) => setScreen({ name: 'trips', intent });

  useEffect(() => {
    if (cloudUser && (screen.name === 'login' || screen.name === 'signup')) {
      setScreen({ name: 'trips', intent: archiveIntent });
    }
  }, [cloudUser, screen.name, archiveIntent]);

  function openArchive(intent: ArchiveIntent, useDemo = false) {
    const action = intent ?? (inviteCodeFromUrl() ? 'join' : null);
    setError('');
    setArchiveIntent(action);
    setDemo(useDemo);
    if (useDemo || userId) showArchive(action);
    else setScreen({ name: 'login' });
  }

  function openTrip(tripId: string, tab: WorkspaceTab = 'overview') {
    setScreen({ name: 'workspace', tripId, tab });
  }

  async function signOut() {
    try {
      await signOutUser();
      if (userId) void clearTripCache(userId).catch(() => { /* Optional offline cache. */ });
      cloud.clear();
      setSession(null);
      setManagementNotice('');
      setError('');
      setScreen({ name: 'landing' });
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function createTrip(input: CreateTripInput) {
    if (cloudUser) {
      const { tripId } = await createTripInSupabase(input);
      await cloud.refresh();
      openTrip(tripId);
    } else if (demo) {
      const trip = createDemoTrip(input);
      setDemoTrips((entries) => [trip, ...entries]);
      openTrip(trip.id);
    } else {
      throw new Error('Sign in to create a trip.');
    }
  }

  async function joinTrip(code: string, name: string) {
    if (cloudUser) {
      const { tripId } = await joinTripInSupabase(code);
      await cloud.refresh();
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState(window.history.state, '', url);
      openTrip(tripId, 'members');
      return null;
    }
    if (!demo) throw new Error('Sign in to join a trip.');
    const target = demoTrips.find((trip) => trip.inviteCode.toUpperCase() === code);
    if (!target) return `No trip found for pass code "${code}". Available passes: ${demoTrips.map(({ inviteCode }) => inviteCode).join(', ')}.`;
    const traveller = createDemoTraveller(name, new Date().toISOString());
    setDemoTrips((entries) => entries.map((trip) => trip.id === target.id
      ? { ...trip, members: [...trip.members, traveller] } : trip));
    openTrip(target.id, 'members');
    return null;
  }

  if (screen.name === 'landing') {
    return <LandingPage featuredTrip={featuredTrip} isSignedIn={Boolean(session)}
      onCreateTrip={() => openArchive('create')} onJoinTrip={() => openArchive('join')}
      onOpenMyTrips={() => openArchive(null)} onOpenDemoArchive={() => openArchive(null, true)}
      onOpenLogin={() => openArchive(null)} />;
  }

  const goToCover = () => setScreen({ name: 'landing' });
  if (screen.name === 'login' || screen.name === 'signup' || (!session && !demo)) {
    return <AuthScreens mode={screen.name === 'signup' ? 'signup' : 'login'} initialError={callbackError}
      onSwitchMode={(name) => setScreen({ name })} onBackToLanding={goToCover} pendingJoinCode={inviteCodeFromUrl()}
      onAuthSuccess={(nextSession) => { setSession(nextSession); showArchive(archiveIntent); }}
      onEnterDemoMode={() => openArchive(null, true)} />;
  }

  const activeTrip = screen.name === 'workspace' ? trips.find(({ id }) => id === screen.tripId) : undefined;
  const notice = <>
    {managementNotice && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-sage bg-paper p-3 text-sm text-olive">
      <p role="status">{managementNotice}</p>
      <Button variant="ghost" onClick={() => setManagementNotice('')}>Dismiss</Button>
    </div>}
    {cloudUser && <OfflineNotice connected={connected} offline={offline} shellUnavailable={shellUnavailable} trips={trips}
      currentReceiptTrip={screen.name === 'workspace' && screen.tab === 'expenses' ? activeTrip?.id : undefined}
      openReceipts={(id) => openTrip(id, 'expenses')} onError={setError} />}
  </>;

  if (screen.name === 'workspace' && activeTrip) {
    return <TripWorkspace key={activeTrip.id} trip={activeTrip} activeTab={screen.tab} offline={offline} connected={connected}
      ledger={cloudUser ? { kind: 'cloud', userId: cloudUser, email: session?.user.email, refresh: cloud.refresh, remove: cloud.removeTrip } : {
        kind: 'demo',
        update: (change) => setDemoTrips((entries) => entries.map((trip) => trip.id === activeTrip.id ? change(trip) : trip)),
        remove: () => setDemoTrips((entries) => entries.filter(({ id }) => id !== activeTrip.id)),
      }}
      notice={<>{notice}{(error || cloud.error) && <p role="alert" className="mb-4 text-sm text-terracotta-ink">{error || cloud.error}</p>}</>}
      onTabChange={(tab) => openTrip(activeTrip.id, tab)} onManagementNotice={setManagementNotice}
      onNavigateLanding={goToCover} onNavigateTrips={() => showArchive()} onNavigateAuth={() => openArchive(null)} onSignOut={signOut} />;
  }

  return <MyTripsPage trips={trips} notice={notice} canConnect={connected}
    initialAction={screen.name === 'trips' ? screen.intent : null} initialJoinCode={inviteCodeFromUrl()}
    profileName={cloudUser ? profileName || undefined : undefined}
    onSaveProfile={cloudUser ? async (name) => {
      await saveProfileName(name);
      setProfile({ userId: cloudUser, name });
      await cloud.refresh();
    } : undefined}
    onSelectTrip={openTrip} archiveError={error || cloud.error} onRefresh={cloudUser ? cloud.refresh : undefined}
    loading={Boolean(cloudUser && cloud.loading && !error)} onSignOut={cloudUser ? signOut : undefined}
    onCreateTrip={createTrip} onJoinTripByCode={joinTrip} onBackToLanding={goToCover} />;
}
