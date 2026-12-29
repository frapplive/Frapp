/**
 * The keys that name a section of the chat sidebar (#2877), shared by the API
 * that stores a member's collapsed sections and by both clients that draw them.
 *
 * One grammar, because the server stores these strings and each client looks
 * its own sections up by them: a key one side spells differently from the
 * other is a fold that never applies, with nothing to say why.
 *
 * The fixed groups have no row of their own, so they are named by word. A
 * chapter category is `category:<its uuid>` and a council's channels are
 * `council:<its uuid>`, lower-case, the way Postgres prints a uuid. The rule is `spec/behavior/chat/README.md` § Sidebar
 * arrangement.
 */

/**
 * The fixed groups, in the order the sidebar draws them around categories.
 * `needs-you` holds no channels: it is the section over the list (#8301),
 * whose fold is kept with the others so it follows the member.
 */
export const SIDEBAR_FIXED_SECTION_KEYS = [
  "needs-you",
  "pinned",
  "channels",
  "direct",
  "system",
] as const;

export type SidebarFixedSectionKey =
  (typeof SIDEBAR_FIXED_SECTION_KEYS)[number];

/** A section key: a fixed group, `category:<uuid>` or `council:<uuid>`. */
export type SidebarSectionKey =
  SidebarFixedSectionKey | `category:${string}` | `council:${string}`;

const CATEGORY_PREFIX = "category:";
const COUNCIL_PREFIX = "council:";

const LOWER_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The section key for a chapter category. Lower-cases the id, so a key built
 * from an id a client received in upper case still matches the stored one.
 */
export function categorySectionKey(categoryId: string): SidebarSectionKey {
  return `${CATEGORY_PREFIX}${categoryId.toLowerCase()}`;
}

/** The section key for the channels a council shares with its chapters. */
export function councilSectionKey(councilId: string): SidebarSectionKey {
  return `${COUNCIL_PREFIX}${councilId.toLowerCase()}`;
}

/**
 * The category id a key names, or `null` for any other section or a
 * malformed key.
 */
export function categoryIdFromSectionKey(key: string): string | null {
  return idAfter(CATEGORY_PREFIX, key);
}

/** The council id a key names, or `null` for any other section. */
export function councilIdFromSectionKey(key: string): string | null {
  return idAfter(COUNCIL_PREFIX, key);
}

function idAfter(prefix: string, key: string): string | null {
  if (!key.startsWith(prefix)) return null;
  const id = key.slice(prefix.length);
  return LOWER_UUID.test(id) ? id : null;
}

/** Whether a string is a well-formed section key. */
export function isSidebarSectionKey(key: string): key is SidebarSectionKey {
  return (
    (SIDEBAR_FIXED_SECTION_KEYS as readonly string[]).includes(key) ||
    categoryIdFromSectionKey(key) !== null ||
    councilIdFromSectionKey(key) !== null
  );
}

/**
 * How the channels inside each sidebar section sort, the member's own choice
 * (#2877), stored on `chat_sidebar_preferences.sort`:
 *
 * - `chapter`: the chapter's own order (officers drag it, #4178), then A to Z.
 *   The default.
 * - `recent`: the newest latest message first (`GET /v1/channels/latest`),
 *   a channel with no message after every one with one, then A to Z.
 * - `alpha`: A to Z by the name the row shows.
 *
 * The API refuses anything else, and the migration's check holds the same list.
 */
export const SIDEBAR_SORTS = ["chapter", "recent", "alpha"] as const;

export type SidebarSort = (typeof SIDEBAR_SORTS)[number];

export const DEFAULT_SIDEBAR_SORT: SidebarSort = "chapter";

export function isSidebarSort(value: unknown): value is SidebarSort {
  return (
    typeof value === "string" &&
    (SIDEBAR_SORTS as readonly string[]).includes(value)
  );
}
