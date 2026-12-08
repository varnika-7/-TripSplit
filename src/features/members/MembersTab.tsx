import React from 'react';
import {
  Check,
  Copy,
  ShieldCheck,
  Ticket,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type { MemberRole, Trip, TripMember } from '../../types/trip';
import { travellerInitials } from '../../domain/travellers';
import { useClipboardFeedback } from '../../components/ui/useClipboardFeedback';
import {
  Badge,
  Button,
  Card,
  MemberAvatar,
  TravelStamp,
} from '../../components/ui/Primitives';

const PALETTE_SWATCHES = ['#343F2E', '#78866B', '#C39C77', '#B96343'];

export function MembersTab({
  trip,
  allowManualAdd = true,
  canManage = true,
  onAddMember,
  onToggleMemberLeave,
  onToggleRole,
}: {
  trip: Trip;
  allowManualAdd?: boolean;
  canManage?: boolean;
  onAddMember: (member: TripMember) => void;
  onToggleMemberLeave: (memberId: string) => void;
  onToggleRole: (memberId: string) => void;
}) {
  const [newName, setNewName] = React.useState('');
  const [newEmail, setNewEmail] = React.useState('');
  const [joinDate, setJoinDate] = React.useState(`${trip.startDate}T09:00`);
  const [newRole, setNewRole] = React.useState<MemberRole>('member');

  const inviteUrl = `${window.location.origin}/?join=${encodeURIComponent(trip.inviteCode)}`;
  const { status: copyStatus, copy: copyInvite } = useClipboardFeedback(inviteUrl);

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    const [firstName] = name.split(/\s+/);
    if (!firstName || !Number.isFinite(Date.parse(joinDate))) return;
    onAddMember({
      id: crypto.randomUUID(),
      name,
      email: newEmail.trim() || `${firstName.toLowerCase()}@tripsplit.demo`,
      initials: travellerInitials(name),
      accentColor: PALETTE_SWATCHES[trip.members.length % PALETTE_SWATCHES.length] ?? '#343F2E',
      role: newRole,
      status: 'active',
      joinedAt: joinDate,
      leftAt: null,
    });
    setNewName('');
    setNewEmail('');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
          Group Travel Manifest
        </div>
        <h1 className="mt-1 font-display text-2xl font-semibold text-olive sm:text-3xl">
          Travellers &amp; Participation Windows
        </h1>
      </div>

      {/* Shareable Invite Ticket */}
      <section className="overflow-hidden rounded-md border border-hairline bg-paper shadow-ticket">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-olive px-6 py-4 text-paper">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-4 w-4 text-sand-light" />
            <span className="font-mono text-xs uppercase tracking-[0.16em]">
              Shareable Invite Ticket
            </span>
          </div>
          <span className="font-mono text-xs text-sand-light">
            PASS CODE: {trip.inviteCode || 'Unavailable'}
          </span>
        </div>

        <div className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl space-y-1">
            <h2 className="font-display text-lg font-semibold text-olive">
              Invite companions to {trip.name}
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              Anyone joining mid-trip receives an exact join timestamp so earlier
              expenses are skipped automatically unless overridden by a Trip Admin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-sm border border-hairline bg-parchment px-3 py-2 font-mono text-xs text-olive">
              {trip.inviteCode || 'No active pass available'}
            </div>
            <Button variant="terracotta" disabled={!trip.inviteCode || Boolean(trip.archivedAt)} onClick={() => void copyInvite()} className="text-xs">
              {copyStatus === 'copied' ? (
                <>
                  <Check className="h-4 w-4" />
                  Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy Invite Link
                </>
              )}
            </Button>
            <span role="status" className="sr-only">{copyStatus === 'copied' ? 'Invitation link copied' : ''}</span>
          </div>
        </div>
        {copyStatus === 'failed' && <p role="alert" className="mt-3 break-all text-xs">Clipboard unavailable. Share this link: {inviteUrl}</p>}
      </section>

      {/* Add Late Joiner / Member Form */}
      {allowManualAdd && <Card className="p-5">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted">
          <UserPlus className="h-4 w-4 text-terracotta" />
          Add Traveller to Manifest (Supports Late Joiners)
        </div>
        <form
          onSubmit={handleAdd}
          className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end"
        >
          <div>
            <label htmlFor="member-name" className="mb-1 block font-mono text-[10px] uppercase text-muted">
              Name
            </label>
            <input id="member-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Traveller name"
              className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
            />
          </div>
          <div>
            <label htmlFor="member-joined-at" className="mb-1 block font-mono text-[10px] uppercase text-muted">
              Join Date &amp; Time
            </label>
            <input id="member-joined-at"
              type="datetime-local"
              value={joinDate}
              onChange={(e) => setJoinDate(e.target.value)}
              className="w-full rounded-sm border border-hairline bg-parchment/40 px-2.5 py-2 font-mono text-xs text-olive outline-none focus:border-olive"
            />
          </div>
          <div>
            <label htmlFor="member-role" className="mb-1 block font-mono text-[10px] uppercase text-muted">
              Role
            </label>
            <select id="member-role"
              value={newRole}
              onChange={({ target }) => {
                if (target.value === 'admin' || target.value === 'member') setNewRole(target.value);
              }}
              className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
            >
              <option value="member">Member</option>
              <option value="admin">Trip Admin</option>
            </select>
          </div>
          <Button type="submit" variant="primary" className="w-full text-xs">
            Add to Manifest
          </Button>
        </form>
      </Card>}

      {/* Member Manifest Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {trip.members.map((member) => {
          const isLateJoiner =
            Date.parse(member.joinedAt.slice(0, 10)) > Date.parse(trip.startDate);
          return (
            <Card key={member.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <MemberAvatar
                    initials={member.initials}
                    color={member.accentColor}
                    size="lg"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-olive">
                        {member.name}
                      </h3>
                      <Badge
                        variant={member.role === 'admin' ? 'olive' : 'neutral'}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {member.role === 'admin' ? 'Admin' : 'Member'}
                      </Badge>
                    </div>
                    <p className="font-mono text-[11px] text-muted">
                      {member.email}
                    </p>
                  </div>
                </div>

                <TravelStamp
                  label={member.status === 'active' ? 'Active' : 'Left Trip'}
                  tone={member.status === 'active' ? 'sage' : 'terracotta'}
                  className="px-2 py-0.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-sm border border-hairline bg-parchment/60 p-3 font-mono text-xs">
                <div>
                  <div className="text-[10px] uppercase text-muted">
                    Joined Window
                  </div>
                  <div className="mt-0.5 font-semibold text-olive">
                    {new Date(member.joinedAt).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  {isLateJoiner && (
                    <span className="mt-1 inline-block text-[10px] text-terracotta-ink">
                      Late joiner (prior costs skipped)
                    </span>
                  )}
                </div>

                <div>
                  <div className="text-[10px] uppercase text-muted">
                    Exit Window
                  </div>
                  <div className="mt-0.5 font-semibold text-olive">
                    {member.leftAt
                      ? new Date(member.leftAt).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Full trip duration'}
                  </div>
                  {member.leftAt && (
                    <span className="mt-1 inline-block text-[10px] text-terracotta-ink">
                      Early departure (later costs skipped)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
                <button
                  type="button"
                  disabled={!canManage || Boolean(trip.ownerId && member.userId === trip.ownerId)}
                  onClick={() => onToggleRole(member.id)}
                  className="rounded-sm border border-hairline px-2.5 py-1 font-mono text-[11px] text-muted hover:text-olive"
                >
                  Switch to {member.role === 'admin' ? 'Member' : 'Admin'}
                </button>
                <button
                  type="button"
                  disabled={!canManage || Boolean(trip.ownerId && member.userId === trip.ownerId)}
                  onClick={() => onToggleMemberLeave(member.id)}
                  className="inline-flex items-center gap-1 rounded-sm border border-hairline px-2.5 py-1 font-mono text-[11px] text-terracotta-ink hover:border-terracotta"
                >
                  <UserMinus className="h-3 w-3" />
                  {member.status === 'active' ? 'Mark Left' : 'Re-activate'}
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
