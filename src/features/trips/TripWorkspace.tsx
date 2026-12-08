import { lazy, Suspense, useState, type ReactNode } from 'react';
import { WorkspaceShell, type WorkspaceTab } from '../../components/layout/WorkspaceShell';
import { errorMessage } from '../../lib/errors';
import { listPending } from '../../services/offlineStore';
import {
  deleteTripExpense, manageTrip, recordTripPayment, saveTripExpense, saveTripRoute, saveTripSettings,
  setMemberStatusInSupabase, setTripStatusInSupabase, updateMemberRoleInSupabase, type TripManagementAction,
} from '../../services/tripService';
import type { useOfflineExpenses } from '../../services/useOfflineExpenses';
import type { Expense, RouteLeg, RouteStop, SettlementTransfer, Trip, TripDetails, TripMember } from '../../types/trip';
import { toggleDemoParticipation } from './demoTrips';
import { TripManagement } from './TripManagement';

const ExpensesTab = lazy(() => import('../expenses/ExpensesTab').then(({ ExpensesTab }) => ({ default: ExpensesTab })));
const ItineraryTab = lazy(() => import('../itinerary/ItineraryTab').then(({ ItineraryTab }) => ({ default: ItineraryTab })));
const MembersTab = lazy(() => import('../members/MembersTab').then(({ MembersTab }) => ({ default: MembersTab })));
const OverviewTab = lazy(() => import('../dashboard/OverviewTab').then(({ OverviewTab }) => ({ default: OverviewTab })));
const SettlementTab = lazy(() => import('../settlement/SettlementTab').then(({ SettlementTab }) => ({ default: SettlementTab })));

type Ledger =
  | { kind: 'demo'; update: (change: (trip: Trip) => Trip) => void; remove: () => void }
  | { kind: 'cloud'; userId: string; email?: string; refresh: () => Promise<void>; remove: (id: string) => void };

const MANAGEMENT_NOTICES: Record<TripManagementAction, string> = {
  archive: 'Trip archived.', restore: 'Trip restored.', transfer: 'Ownership transferred.',
  leave: 'You left the trip.', delete: 'Trip permanently deleted.',
};

interface WorkspaceProps {
  trip: Trip;
  ledger: Ledger;
  activeTab: WorkspaceTab;
  connected: boolean;
  offline: ReturnType<typeof useOfflineExpenses>;
  notice: ReactNode;
  onManagementNotice: (notice: string) => void;
  onTabChange: (tab: WorkspaceTab) => void;
  onNavigateLanding: () => void;
  onNavigateTrips: () => void;
  onNavigateAuth: () => void;
  onSignOut: () => Promise<void>;
}

export function TripWorkspace({
  trip, ledger, connected, activeTab, offline, notice, onManagementNotice,
  onTabChange, onNavigateLanding, onNavigateTrips, onNavigateAuth, onSignOut,
}: WorkspaceProps) {
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminError, setAdminError] = useState('');
  const member = ledger.kind === 'cloud' ? trip.members.find(({ userId }) => userId === ledger.userId) : undefined;
  const archived = Boolean(trip.archivedAt);
  const canManage = !archived && (ledger.kind === 'demo' || (member?.role === 'admin' && member.status === 'active'));
  const canEdit = !archived && (ledger.kind === 'demo' || (member?.status === 'active' && trip.status !== 'completed'));
  const isOwner = ledger.kind === 'demo' || trip.ownerId === ledger.userId;
  const pending = offline.pending.filter((draft) => draft.tripId === trip.id);

  // Refresh after a rejected cloud write too, since a version conflict can
  // mean the form was working with an older snapshot.
  async function writeCloud(operation: () => Promise<void>) {
    if (ledger.kind !== 'cloud') return;
    try { await operation(); }
    finally { await ledger.refresh(); }
  }

  async function writeAsAdmin(operation: () => Promise<void>) {
    if (!canManage || !connected || adminSaving) return;
    setAdminSaving(true);
    setAdminError('');
    try { await writeCloud(operation); }
    catch (error) { setAdminError(errorMessage(error)); }
    finally { setAdminSaving(false); }
  }

  async function editTrip(baseTrip: Trip, details: TripDetails) {
    if (ledger.kind === 'cloud') await writeCloud(() => saveTripSettings(baseTrip, details));
    else ledger.update((current) => ({
      ...current, ...details,
      stops: current.stops.map((stop) => {
        if (stop.isOrigin) return { ...stop, name: details.origin };
        if (stop.isDestination) return { ...stop, name: details.destination };
        return stop;
      }),
    }));
    onManagementNotice('Trip details updated.');
  }

  async function actOnTrip(baseTrip: Trip, action: TripManagementAction, memberId?: string) {
    const removesTrip = action === 'delete' || action === 'leave';
    if (ledger.kind === 'cloud') {
      if (removesTrip || action === 'archive') {
        const drafts = await listPending(ledger.userId);
        if (drafts.some((draft) => draft.tripId === baseTrip.id)) {
          throw new Error('Sync the pending receipts on this device before continuing.');
        }
      }
      await writeCloud(() => manageTrip(baseTrip, action, memberId));
      if (removesTrip) ledger.remove(baseTrip.id);
    } else if (removesTrip) {
      ledger.remove();
    } else {
      ledger.update((current) => ({ ...current, archivedAt: action === 'archive' ? new Date().toISOString() : null }));
    }
    onManagementNotice(MANAGEMENT_NOTICES[action]);
    if (removesTrip) onNavigateTrips();
  }

  async function updateRoute(stops: RouteStop[], legs: RouteLeg[], routeVersion?: number) {
    if (ledger.kind === 'cloud') {
      await writeCloud(() => saveTripRoute({ ...trip, routeVersion }, stops, legs));
      return;
    }
    const origin = stops[0];
    const destination = stops[stops.length - 1];
    if (!origin || !destination || origin === destination) throw new Error('A route needs at least two stops.');
    ledger.update((current) => ({ ...current, stops, legs, origin: origin.name, destination: destination.name }));
  }

  async function saveExpense(expense: Expense, shares: Record<string, number>) {
    if (ledger.kind === 'demo') {
      ledger.update((current) => {
        const saved = { ...expense, savedSharesMinor: shares };
        const expenses = current.expenses.some(({ id }) => id === expense.id)
          ? current.expenses.map((entry) => entry.id === expense.id ? saved : entry)
          : [...current.expenses, saved];
        return { ...current, expenses };
      });
      return;
    }
    if (expense.version !== undefined) {
      if (!connected) throw new Error('Reconnect to edit a synced receipt.');
      await writeCloud(() => saveTripExpense(trip.id, expense, ledger.userId));
      return;
    }
    try {
      await offline.enqueue({ id: expense.id, userId: ledger.userId, tripId: trip.id, tripName: trip.name, expense });
    } catch (error) {
      if (!connected) throw error;
      await writeCloud(() => saveTripExpense(trip.id, expense, ledger.userId));
    }
  }

  async function deleteExpense(expense: Expense) {
    if (ledger.kind === 'cloud') await writeCloud(() => deleteTripExpense(trip.id, expense));
    else ledger.update((current) => ({ ...current, expenses: current.expenses.filter(({ id }) => id !== expense.id) }));
  }

  function toggleMemberStatus(memberId: string) {
    const target = trip.members.find(({ id }) => id === memberId);
    if (!target) return;
    const status = target.status === 'active' ? 'left' : 'active';
    if (ledger.kind === 'cloud') {
      void writeAsAdmin(() => setMemberStatusInSupabase(trip.id, memberId, status));
    } else {
      const now = new Date().toISOString();
      ledger.update((current) => ({
        ...current, members: current.members.map((entry) => entry.id === memberId ? toggleDemoParticipation(entry, now) : entry),
      }));
    }
  }

  function toggleMemberRole(memberId: string) {
    const target = trip.members.find(({ id }) => id === memberId);
    if (!target) return;
    const role = target.role === 'admin' ? 'member' : 'admin';
    if (ledger.kind === 'cloud') void writeAsAdmin(() => updateMemberRoleInSupabase(trip.id, memberId, role));
    else ledger.update((current) => ({
      ...current, members: current.members.map((entry) => entry.id === memberId ? { ...entry, role } : entry),
    }));
  }

  function toggleCompletion() {
    const status = trip.status === 'completed' ? 'ongoing' : 'completed';
    if (ledger.kind === 'cloud') void writeAsAdmin(() => setTripStatusInSupabase(trip.id, status));
    else ledger.update((current) => ({ ...current, status }));
  }

  async function recordPayment(transfer: SettlementTransfer, id: string, ledgerRevision?: number) {
    if (ledger.kind === 'cloud') await writeCloud(() => recordTripPayment({ ...trip, ledgerRevision }, transfer, id));
    else ledger.update((current) => ({
      ...current,
      settlements: [...(current.settlements ?? []), { ...transfer, id, paidAt: new Date().toISOString(), recordedBy: 'demo' }],
    }));
  }

  function renderSection() {
    switch (activeTab) {
      case 'overview':
        return <OverviewTab trip={trip} onNavigateTab={onTabChange}
          settings={<TripManagement trip={trip} isOwner={isOwner} memberId={member?.id} connected={connected}
            pendingCount={pending.length} onEdit={editTrip} onAct={actOnTrip} />} />;
      case 'itinerary':
        return <ItineraryTab trip={trip} canEdit={canEdit && connected} canChangeEndpoints={isOwner} onUpdateRoute={updateRoute} />;
      case 'expenses':
        return <ExpensesTab trip={trip} canEdit={canEdit} canOverride={canManage} canEditExisting={connected && !archived}
          pending={pending} syncing={offline.syncing} onRetryPending={offline.retry} onSaveExpense={saveExpense} onDeleteExpense={deleteExpense} />;
      case 'members':
        return <MembersTab trip={trip} allowManualAdd={ledger.kind === 'demo' && !archived}
          canManage={canManage && !adminSaving && connected} onToggleMemberLeave={toggleMemberStatus} onToggleRole={toggleMemberRole}
          onAddMember={(newMember: TripMember) => {
            if (ledger.kind === 'demo') ledger.update((current) => ({ ...current, members: [...current.members, newMember] }));
          }} />;
      case 'settlement':
        return <SettlementTab trip={trip} memberId={member?.id} canPay={connected && !archived}
          canManage={canManage && !adminSaving && connected} onRecordPayment={recordPayment} onToggleTripComplete={toggleCompletion} />;
    }
  }

  const editingSection = activeTab === 'itinerary' || activeTab === 'expenses';
  const readOnlyMessage = archived ? 'This trip is archived and read-only.' : trip.status === 'completed'
    ? 'A Trip Admin can reopen this trip for editing.' : 'Only active trip members can make changes.';
  return (
    <WorkspaceShell trip={trip} isDemoMode={ledger.kind === 'demo'} userEmail={ledger.kind === 'cloud' ? ledger.email ?? null : null}
      activeTab={activeTab} onTabChange={onTabChange} onNavigateLanding={onNavigateLanding} onNavigateTrips={onNavigateTrips}
      onNavigateAuth={onNavigateAuth} onSignOut={onSignOut}>
      {notice}
      {adminError && <p role="alert" className="mb-4 text-sm text-terracotta-ink">{adminError}</p>}
      {!canEdit && editingSection && <p className="mb-4 text-sm text-muted">{readOnlyMessage}</p>}
      <Suspense fallback={<p role="status" className="p-4 text-sm text-muted">Loading trip section…</p>}>
        {renderSection()}
      </Suspense>
    </WorkspaceShell>
  );
}
