import { Button } from '../../components/ui/Primitives';
import { errorMessage } from '../../lib/errors';
import type { useOfflineExpenses } from '../../services/useOfflineExpenses';
import type { Trip } from '../../types/trip';

export const OFFLINE_SHELL_FAILURE = 'tripsplit-offline-shell-unavailable';

export function OfflineNotice({ connected, offline, shellUnavailable, trips, currentReceiptTrip, openReceipts, onError }: {
  connected: boolean;
  offline: ReturnType<typeof useOfflineExpenses>;
  shellUnavailable: boolean;
  trips: Trip[];
  currentReceiptTrip?: string;
  openReceipts: (tripId: string) => void;
  onError: (message: string) => void;
}) {
  const { pending, syncing, error, online, retry, sync } = offline;
  if (connected && !pending.length && !error && !shellUnavailable) return null;
  return (
    <section aria-label="Offline ledger" className="mb-4 rounded-sm border border-hairline bg-paper p-3 text-sm text-olive">
      <div role="status">
        {!connected && <p>Offline ledger · You can log new receipts for cached trips.</p>}
        {pending.length > 0 && <p>{pending.length} pending {pending.length === 1 ? 'receipt' : 'receipts'}{syncing && ' · syncing…'}</p>}
        {error && <p>{error}</p>}
        {shellUnavailable && <p>Offline startup is unavailable on this device. Keep TripSplit open to log receipts without a connection.</p>}
      </div>
      {pending.filter(({ tripId }) => tripId !== currentReceiptTrip).map((draft) => {
        const hasTrip = trips.some(({ id }) => id === draft.tripId);
        const label = `${draft.tripName} · ${draft.expense.title}`;
        return (
          <p key={draft.id} className="mt-1">
            {hasTrip ? <button type="button" className="underline" onClick={() => openReceipts(draft.tripId)}>{label}</button> : label}
            {draft.error && ` · Needs attention: ${draft.error}`}
            {draft.error && !hasTrip && (
              <Button variant="ghost" disabled={!online || syncing}
                onClick={() => void retry(draft).catch((failure: unknown) => onError(errorMessage(failure)))}>Retry</Button>
            )}
          </p>
        );
      })}
      {online && pending.some((draft) => !draft.error) && (
        <Button variant="ghost" disabled={syncing} onClick={() => void sync()}>Sync Now</Button>
      )}
    </section>
  );
}
