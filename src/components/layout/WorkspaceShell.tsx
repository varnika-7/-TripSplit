import React from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Receipt,
  Users,
} from 'lucide-react';
import type { Trip } from '../../types/trip';
import { Badge, SessionStatusBanner, Wordmark } from '../ui/Primitives';
import { cn } from '../../lib/cn';
import { useClipboardFeedback } from '../ui/useClipboardFeedback';

export type WorkspaceTab =
  | 'overview'
  | 'itinerary'
  | 'expenses'
  | 'members'
  | 'settlement';

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Journal Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'itinerary', label: 'Itinerary', shortLabel: 'Itinerary', icon: MapPin },
  { id: 'expenses', label: 'Expense Ledger', shortLabel: 'Expenses', icon: Receipt },
  { id: 'members', label: 'Travel Manifest', shortLabel: 'Members', icon: Users },
  { id: 'settlement', label: 'Journey Summary', shortLabel: 'Summary', icon: FileSpreadsheet },
];

const STATUS_LABELS: Record<Trip['status'], string> = {
  upcoming: 'Upcoming Pass',
  ongoing: 'Ongoing Journey',
  completed: 'Journey Complete',
};

export function WorkspaceShell({
  trip,
  isDemoMode,
  userEmail,
  activeTab,
  onTabChange,
  onNavigateLanding,
  onNavigateTrips,
  onNavigateAuth,
  onSignOut,
  children,
}: {
  trip: Trip;
  isDemoMode: boolean;
  userEmail: string | null;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onNavigateLanding: () => void;
  onNavigateTrips: () => void;
  onNavigateAuth: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const { status: copyStatus, copy: copyInviteCode } = useClipboardFeedback(trip.inviteCode);
  const main = React.useRef<HTMLElement>(null);
  const navigate = (tab: WorkspaceTab) => {
    onTabChange(tab);
    main.current?.focus();
  };


  return (
    <div className="min-h-screen bg-parchment paper-grain pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <a href="#trip-content" className="sr-only z-50 rounded-sm bg-paper px-4 py-2 text-olive focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to trip content</a>
      <SessionStatusBanner
        isDemoMode={isDemoMode}
        userEmail={userEmail}
        onOpenAuth={onNavigateAuth}
        onSignOut={userEmail ? onSignOut : undefined}
      />

      <div className="lg:flex">
        {/* Desktop Forest Olive Sidebar */}
        <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-olive-deep lg:bg-olive lg:px-5 lg:py-6 lg:text-paper">
          <div className="space-y-7">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onNavigateLanding}
                className="text-left"
              >
                <Wordmark dark size="lg" />
              </button>
              <button
                type="button"
                onClick={onNavigateTrips}
                className="inline-flex items-center gap-1.5 rounded-sm border border-paper/20 px-2.5 py-1 text-[11px] font-medium text-paper/90 transition hover:bg-paper/10"
              >
                <FolderKanban className="h-3.5 w-3.5" />
                My Trips
              </button>
            </div>

            {/* Active Boarding Stub */}
            <div className="rounded-sm border border-paper/20 bg-olive-deep p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-sand-light">
                  {STATUS_LABELS[trip.status]}
                </span>
                <span className="font-mono text-[10px] text-paper/70">
                  {trip.baseCurrency}
                </span>
              </div>
              <h2 className="mt-1.5 font-display text-base font-semibold leading-snug text-paper">
                {trip.name}
              </h2>
              <p className="mt-1 font-mono text-[11px] text-paper/75">
                {trip.origin} → {trip.destination}
              </p>
              <div className="mt-3 flex items-center justify-between border-t border-dashed border-paper/20 pt-2.5">
                <div>
                  <div className="font-mono text-[9px] uppercase tracking-wider text-paper/60">
                    Pass Code
                  </div>
                  <div className="font-mono text-xs font-semibold text-sand-light">
                    {trip.inviteCode}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!trip.inviteCode || Boolean(trip.archivedAt)}
                  onClick={() => void copyInviteCode()}
                  className="inline-flex items-center gap-1 rounded-sm border border-paper/20 px-2 py-1 font-mono text-[10px] text-paper transition hover:bg-paper/10"
                >
                  {copyStatus === 'copied' ? (
                    <>
                      <Check className="h-3 w-3 text-sand-light" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      {copyStatus === 'failed' ? 'Copy failed' : 'Copy'}
                    </>
                  )}
                </button>
                <span role="status" className="sr-only">
                  {copyStatus === 'copied' ? 'Invite code copied' : copyStatus === 'failed' ? 'Could not copy invite code' : ''}
                </span>
              </div>
            </div>

            {/* Navigation */}
            <nav className="space-y-1" aria-label="Trip sections">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigate(item.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-paper text-olive'
                        : 'text-paper hover:bg-paper/10'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 border-t border-paper/15 pt-4 text-xs text-paper/75">
            <div className="flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-sand-light" />
              <span>
                {isDemoMode ? 'Isolated Demo Archive' : 'Cloud Trip Ledger'}
              </span>
            </div>
            <div className="font-mono text-[10px] text-paper/55">
              {trip.stops.length} stops · {trip.members.length} travellers
            </div>
            {userEmail && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-sand-light hover:underline"
              >
                <LogOut className="h-3 w-3" />
                Sign Out
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="min-w-0 flex-1">
          {/* Mobile Header */}
          <header className="sticky top-0 z-20 border-b border-hairline bg-paper lg:hidden">
            <div className="flex items-center justify-between px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={onNavigateTrips}
                  className="rounded-sm border border-hairline px-2 py-1 font-mono text-[11px] font-medium text-olive"
                >
                  Trips
                </button>
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-semibold text-olive">
                    {trip.name}
                  </div>
                  <div className="truncate font-mono text-[11px] text-muted">
                    {trip.origin} → {trip.destination}
                  </div>
                </div>
              </div>
              <Badge variant="sand" className="shrink-0 font-mono text-[10px]">
                {trip.inviteCode}
              </Badge>
            </div>
          </header>

          {/* Desktop Section Subheader */}
          <header className="hidden border-b border-hairline bg-paper lg:block">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-8 py-4">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
                  {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
                </span>
                <span className="text-hairline">/</span>
                <span className="font-mono text-xs text-olive">
                  {trip.startDate} — {trip.endDate}
                </span>
                <Badge
                  variant={
                    trip.status === 'completed'
                      ? 'sage'
                      : trip.status === 'ongoing'
                      ? 'terracotta'
                      : 'sand'
                  }
                >
                  {STATUS_LABELS[trip.status]}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onNavigateTrips}
                  className="rounded-sm border border-hairline bg-parchment/60 px-3 py-1.5 text-xs font-medium text-olive transition hover:border-olive/50"
                >
                  All Trips
                </button>
                <button
                  type="button"
                  onClick={onNavigateLanding}
                  className="rounded-sm border border-hairline bg-paper px-3 py-1.5 text-xs font-medium text-muted transition hover:text-olive"
                >
                  Cover Page
                </button>
              </div>
            </div>
          </header>

          <main id="trip-content" ref={main} tabIndex={-1} className="mx-auto max-w-6xl scroll-mt-20 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Trip sections">
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(item.id)}
                className={cn(
                  'flex min-h-12 flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-medium transition-colors',
                  active
                    ? 'border-t-2 border-terracotta text-terracotta-ink'
                    : 'text-muted'
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
