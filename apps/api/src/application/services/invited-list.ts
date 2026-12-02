import type { Invite } from '#domain/entities/invite.entity';
import type { Member } from '#domain/entities/member.entity';

/**
 * Directory's Invited list (`spec/behavior/members.md` § Invited list;
 * #6449): who was asked and hasn't joined, and who joined or whose invite
 * ran out lately. Pure, so the rule is tested without a database; the read
 * and the caller's reach are `InviteService.findInvited`.
 */

/** Joins and invites that ran out stay listed this long, then drop off. */
export const INVITED_RECENT_DAYS = 14;

export type InvitedStatus = 'pending' | 'joined' | 'expired';

/** One row of the Invited list: an invite, or one person who joined with one. */
export interface InvitedRow {
  /** The invite's id: what revoke and send-again name. */
  id: string;
  /** The token the join link is built from. Never shown. */
  token: string;
  /** The role name joining grants. */
  role: string;
  /** The address it was emailed to; null for a link. */
  email: string | null;
  /** True for a chapter link, which many people join with. */
  reusable: boolean;
  /**
   * `pending` in `waiting`. In `recent`, `joined` for a row about someone who
   * joined and `expired` for an invite that ran out.
   */
  status: InvitedStatus;
  created_at: string;
  expires_at: string;
  /** Who sent or made it. */
  invited_by_id: string;
  /** Empty when they can't be resolved (their account is gone). */
  invited_by_name: string;
  /**
   * Who joined, on a `joined` row. Null on the others, and on a join from
   * before joins were tied to their invite or by someone since removed.
   */
  joined_user_id: string | null;
  joined_name: string | null;
  /** When they joined; null unless `joined`. */
  joined_at: string | null;
  /**
   * How many current members joined with this invite: 0 or 1 for an emailed
   * invite, any number for a chapter link.
   */
  use_count: number;
}

export interface InvitedList {
  /** Still joinable, newest first. Its length is the Invited tab's count. */
  waiting: InvitedRow[];
  /**
   * Joined, or ran out, in the last {@link INVITED_RECENT_DAYS} days, the
   * most recent first. One row per person who joined, so a chapter link two
   * people used is two rows.
   */
  recent: InvitedRow[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The list from the chapter's invites the caller may see and its current
 * members. Revoked invites are gone from it: the officer took them back.
 */
export function buildInvitedList(input: {
  invites: readonly Invite[];
  members: readonly Pick<
    Member,
    'user_id' | 'joined_via_invite_id' | 'created_at'
  >[];
  names: ReadonlyMap<string, string>;
  now: Date;
}): InvitedList {
  const { invites, members, names, now } = input;
  const cutoff = now.getTime() - INVITED_RECENT_DAYS * DAY_MS;
  const recently = (iso: string | null) => {
    const at = iso === null ? Number.NaN : new Date(iso).getTime();
    return !Number.isNaN(at) && at >= cutoff && at <= now.getTime();
  };

  const joinedWith = new Map<string, typeof members>();
  for (const member of members) {
    const id = member.joined_via_invite_id;
    if (!id) continue;
    joinedWith.set(id, [...(joinedWith.get(id) ?? []), member]);
  }

  const row = (
    invite: Invite,
    status: InvitedStatus,
    joined: { user_id: string | null; at: string } | null = null,
  ): InvitedRow => ({
    id: invite.id,
    token: invite.token,
    role: invite.role,
    email: invite.email ?? null,
    reusable: invite.reusable === true,
    status,
    created_at: invite.created_at,
    expires_at: invite.expires_at,
    invited_by_id: invite.created_by,
    invited_by_name: names.get(invite.created_by) ?? '',
    joined_user_id: joined?.user_id ?? null,
    joined_name:
      joined?.user_id == null ? null : (names.get(joined.user_id) ?? ''),
    joined_at: joined?.at ?? null,
    use_count: joinedWith.get(invite.id)?.length ?? 0,
  });

  const waiting: InvitedRow[] = [];
  const recent: { at: string; row: InvitedRow }[] = [];
  for (const invite of invites) {
    if (invite.revoked_at) continue;
    const joiners = joinedWith.get(invite.id) ?? [];
    for (const member of joiners) {
      if (!recently(member.created_at)) continue;
      const joined = { user_id: member.user_id, at: member.created_at };
      recent.push({ at: joined.at, row: row(invite, 'joined', joined) });
    }
    // A used invite nobody here is tied to: a join from before joins were
    // tied to their invite, or by someone since removed. Still a join.
    if (invite.used_at && joiners.length === 0 && recently(invite.used_at)) {
      const joined = { user_id: null, at: invite.used_at };
      recent.push({ at: joined.at, row: row(invite, 'joined', joined) });
    }
    if (invite.used_at) continue;
    if (new Date(invite.expires_at) > now) {
      waiting.push(row(invite, 'pending'));
    } else if (recently(invite.expires_at)) {
      recent.push({ at: invite.expires_at, row: row(invite, 'expired') });
    }
  }

  const newest = (a: string, b: string) =>
    new Date(b).getTime() - new Date(a).getTime();
  return {
    waiting: waiting.sort(
      (a, b) => newest(a.created_at, b.created_at) || (a.id < b.id ? 1 : -1),
    ),
    recent: recent
      .sort((a, b) => newest(a.at, b.at) || (a.row.id < b.row.id ? 1 : -1))
      .map((entry) => entry.row),
  };
}

/** Every user id the list names: who sent each invite and who joined. */
export function invitedListUserIds(
  invites: readonly Invite[],
  members: readonly Pick<Member, 'user_id' | 'joined_via_invite_id'>[],
): string[] {
  const listed = new Set(invites.map((invite) => invite.id));
  return [
    ...new Set([
      ...invites.map((invite) => invite.created_by),
      ...members
        .filter(
          (member) =>
            member.joined_via_invite_id !== null &&
            listed.has(member.joined_via_invite_id),
        )
        .map((member) => member.user_id),
    ]),
  ];
}
