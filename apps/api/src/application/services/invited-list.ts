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
  /** The other roles it grants beside `role` (#8315), by current name. */
  extra_roles: string[];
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

/**
 * An invite as the lists read it (`InviteService.inviteVisibility`): `role`
 * is its role's current name, and `extra_roles` its other roles' current
 * names (#8315).
 */
export type ListedInvite = Invite & { extra_roles: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;

type Joiner = Pick<Member, 'user_id' | 'joined_via_invite_id' | 'created_at'>;

/**
 * The list from the chapter's invites the caller may see and its current
 * members, without names: {@link invitedListUserIds} says whose are needed,
 * and {@link nameInvitedList} writes them in, so only the people on the
 * list are looked up.
 *
 * A revoked invite's own row is gone, since the officer took it back. The
 * people who joined with it before that still joined, so they stay: a
 * chapter link is revoked whenever it is replaced or turned off.
 */
export function buildInvitedList(input: {
  invites: readonly ListedInvite[];
  members: readonly Joiner[];
  now: Date;
}): InvitedList {
  const { invites, members, now } = input;
  const cutoff = now.getTime() - INVITED_RECENT_DAYS * DAY_MS;
  // No upper bound: `now` is read before the rows are, so a join that lands
  // during the read, or a database clock a moment ahead, is still recent.
  const recently = (iso: string | null) => {
    const at = iso === null ? Number.NaN : new Date(iso).getTime();
    return !Number.isNaN(at) && at >= cutoff;
  };

  const joinedWith = new Map<string, Joiner[]>();
  for (const member of members) {
    const id = member.joined_via_invite_id;
    if (!id) continue;
    joinedWith.set(id, [...(joinedWith.get(id) ?? []), member]);
  }

  const row = (
    invite: ListedInvite,
    status: InvitedStatus,
    joined: { user_id: string | null; at: string } | null = null,
  ): InvitedRow => ({
    id: invite.id,
    token: invite.token,
    role: invite.role,
    extra_roles: invite.extra_roles,
    email: invite.email ?? null,
    reusable: invite.reusable === true,
    status,
    created_at: invite.created_at,
    expires_at: invite.expires_at,
    invited_by_id: invite.created_by,
    invited_by_name: '',
    joined_user_id: joined?.user_id ?? null,
    joined_name: null,
    joined_at: joined?.at ?? null,
    use_count: joinedWith.get(invite.id)?.length ?? 0,
  });

  const waiting: InvitedRow[] = [];
  const recent: { at: string; row: InvitedRow }[] = [];
  for (const invite of invites) {
    const joiners = joinedWith.get(invite.id) ?? [];
    for (const member of joiners) {
      if (!recently(member.created_at)) continue;
      const joined = { user_id: member.user_id, at: member.created_at };
      recent.push({ at: joined.at, row: row(invite, 'joined', joined) });
    }
    // From here on the invite speaks for itself, and a revoked one is
    // forgotten. A revoke sets `used_at` too, so this must come first.
    if (invite.revoked_at) continue;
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
  // A tie goes to the higher id, then to the joiner, so the order is total.
  const tie = (a: InvitedRow, b: InvitedRow) =>
    a.id !== b.id
      ? a.id < b.id
        ? 1
        : -1
      : (a.joined_user_id ?? '') < (b.joined_user_id ?? '')
        ? 1
        : -1;
  return {
    waiting: waiting.sort(
      (a, b) => newest(a.created_at, b.created_at) || tie(a, b),
    ),
    recent: recent
      .sort((a, b) => newest(a.at, b.at) || tie(a.row, b.row))
      .map((entry) => entry.row),
  };
}

/** Every user id the list names: who sent each row's invite and who joined. */
export function invitedListUserIds(list: InvitedList): string[] {
  return [
    ...new Set(
      [...list.waiting, ...list.recent].flatMap((row) =>
        row.joined_user_id === null
          ? [row.invited_by_id]
          : [row.invited_by_id, row.joined_user_id],
      ),
    ),
  ];
}

/** The list with its names written in; one that can't be resolved is empty. */
export function nameInvitedList(
  list: InvitedList,
  names: ReadonlyMap<string, string>,
): InvitedList {
  const named = (row: InvitedRow): InvitedRow => ({
    ...row,
    invited_by_name: names.get(row.invited_by_id) ?? '',
    joined_name:
      row.joined_user_id === null
        ? null
        : (names.get(row.joined_user_id) ?? ''),
  });
  return { waiting: list.waiting.map(named), recent: list.recent.map(named) };
}
