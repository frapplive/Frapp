import { parseChannelListEntry } from "./channel-access-lists";
import {
  attendanceTierEntry,
  emptyAttendanceDraft,
  type EventAttendanceDraft,
} from "./event-attendance";

/** What a conversation says about who is in it. */
export interface ConversationAudience {
  type: string;
  /** Who can see an open channel: `null` is the chapter, a list is roles. */
  who_can_see?: readonly string[] | null;
}

/**
 * Who an event made from a conversation is for (#9181): the people in it,
 * none of them required. Server and form both read it, so the event a Find a
 * time makes by itself invites whom New event would have offered.
 *
 * - A channel the whole chapter sees: Everyone.
 * - A channel for some roles: those roles, so someone given the role next
 *   week is invited too, as they are let into the channel.
 * - Anything else (a direct message, a group, a private channel): `readerIds`,
 *   one by one. `null` when they are needed and aren't known, so nobody ever
 *   takes an unread list for an empty one.
 */
export function conversationAttendance(
  channel: ConversationAudience,
  readerIds: readonly string[],
): EventAttendanceDraft;
export function conversationAttendance(
  channel: ConversationAudience,
  readerIds: readonly string[] | null,
): EventAttendanceDraft | null;
export function conversationAttendance(
  channel: ConversationAudience,
  readerIds: readonly string[] | null,
): EventAttendanceDraft | null {
  const open = channel.type === "PUBLIC" || channel.type === "ROLE_GATED";
  if (open && !channel.who_can_see) return emptyAttendanceDraft();
  const entries = open
    ? (channel.who_can_see ?? []).map((entry) =>
        parseChannelListEntry(entry.toLowerCase()),
      )
    : [];
  const roles = entries.flatMap((entry) =>
    entry?.kind === "role"
      ? [entry.id]
      : entry?.kind === "tier"
        ? [attendanceTierEntry(entry.id)]
        : [],
  );
  const optional = (ids: readonly string[]) =>
    Object.fromEntries(ids.map((id) => [id, "optional" as const]));
  // A list that names anyone another way can't be said in roles alone.
  if (roles.length > 0 && roles.length === entries.length) {
    return { everyone: "not_invited", roles: optional(roles), people: {} };
  }
  return (
    readerIds && {
      everyone: "not_invited",
      roles: {},
      people: optional(readerIds),
    }
  );
}
