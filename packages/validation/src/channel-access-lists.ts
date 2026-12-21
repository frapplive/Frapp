/**
 * Who can see and who can post in a channel (#3722): the entries a list holds.
 *
 * A channel or category answers each question with `null` (who can see:
 * everyone in the chapter; who can post: everyone who can see it) or a list
 * of entries. An entry names one kind of thing a member can hold:
 *
 * - `tier:<role_tiers.id>`: every role in that tier.
 * - `role:<roles.id>`: that role.
 * - `group:<chapter_groups.id>`: a pledge class's group's members (#4076).
 *   Manual groups are gone (#6290), and class years and majors never go on
 *   a list.
 * - `user:<users.id>`: that chapter member, on a channel's lists only (#8451).
 *   Categories, documents, drive folders, minutes, tasks and AI suggestions
 *   keep the three-kind `CHANNEL_ACCESS_ENTRY_*` spelling and never name people.
 *
 * A new shared kind is added here, in the database's `chat_access_list_valid`,
 * and in the member's held entries in the API (`RbacService`). A channel-only
 * kind (`user`) is added to `CHANNEL_LIST_ENTRY_*`, `chat_channel_list_valid`,
 * `can_read_chat_channel`, and `accessHolderFromRoles`.
 *
 * The API owns the decision (`canAccessChannel`); this module is the shared
 * spelling, so the editor never sends an entry the server can't parse.
 */

export const CHANNEL_ACCESS_ENTRY_KINDS = ["tier", "role", "group"] as const;

export type ChannelAccessEntryKind =
  (typeof CHANNEL_ACCESS_ENTRY_KINDS)[number];

/** Entries a channel's own lists may hold (#8451): sets plus individual people. */
export const CHANNEL_LIST_ENTRY_KINDS = [
  ...CHANNEL_ACCESS_ENTRY_KINDS,
  "user",
] as const;

export type ChannelListEntryKind = (typeof CHANNEL_LIST_ENTRY_KINDS)[number];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** One entry, exactly as stored: a kind, a colon, a lowercase uuid. */
export const CHANNEL_ACCESS_ENTRY_PATTERN = new RegExp(
  `^(${CHANNEL_ACCESS_ENTRY_KINDS.join("|")}):${UUID}$`,
);

/** One channel-list entry, as stored: `tier:`, `role:`, `group:` or `user:` + lowercase uuid. */
export const CHANNEL_LIST_ENTRY_PATTERN = new RegExp(
  `^(${CHANNEL_LIST_ENTRY_KINDS.join("|")}):${UUID}$`,
);

/** The most entries one list may hold (a chapter imported from Discord can hold 112 roles). */
export const CHANNEL_ACCESS_LIST_MAX = 500;

export function channelAccessEntry(
  kind: ChannelAccessEntryKind,
  id: string,
): string {
  return `${kind}:${id.toLowerCase()}`;
}

export function channelListEntry(
  kind: ChannelListEntryKind,
  id: string,
): string {
  return `${kind}:${id.toLowerCase()}`;
}

export function parseChannelAccessEntry(
  entry: string,
): { kind: ChannelAccessEntryKind; id: string } | null {
  if (!CHANNEL_ACCESS_ENTRY_PATTERN.test(entry)) return null;
  const colon = entry.indexOf(":");
  return {
    kind: entry.slice(0, colon) as ChannelAccessEntryKind,
    id: entry.slice(colon + 1),
  };
}

export function parseChannelListEntry(
  entry: string,
): { kind: ChannelListEntryKind; id: string } | null {
  if (!CHANNEL_LIST_ENTRY_PATTERN.test(entry)) return null;
  const colon = entry.indexOf(":");
  return {
    kind: entry.slice(0, colon) as ChannelListEntryKind,
    id: entry.slice(colon + 1),
  };
}

/**
 * A list as stored: sorted and without repeats, so two lists that say the
 * same thing compare equal (a channel "matches its category" by equality).
 * `null` stays `null`: it means everyone, not an empty list.
 */
export function normalizeChannelAccessList(
  entries: readonly string[] | null | undefined,
): string[] | null {
  if (entries == null) return null;
  return [...new Set(entries.map((entry) => entry.toLowerCase()))].sort();
}

/** Whether two lists say the same thing (`null` equals only `null`). */
export function sameChannelAccessList(
  a: readonly string[] | null | undefined,
  b: readonly string[] | null | undefined,
): boolean {
  const left = normalizeChannelAccessList(a);
  const right = normalizeChannelAccessList(b);
  if (left === null || right === null) return left === right;
  return (
    left.length === right.length &&
    left.every((entry, index) => entry === right[index])
  );
}
