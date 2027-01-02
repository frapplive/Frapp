/**
 * The chapter's Logs (Paul, 2026-11-21): the record of officer changes,
 * read from `chapter_audit_log` on a page in Chapter settings on web and the
 * phone, filterable by kind, person and time. It replaced the
 * `#chapter-audit` chat channel, which only ever held a copy of these rows.
 * `spec/behavior/settings/README.md` § Audit Rules.
 *
 * One copy of the words, the kinds and the windows so both apps say and
 * offer the same, and the API filters by the same kinds.
 */

import {
  ROLE_AREA_FIELDS,
  ROLE_AREAS,
  ROLE_INCLUSION_COPY,
} from "./role-inclusion";

/** The page's name, on the settings row, its header and the phone screen. */
export const CHAPTER_LOGS_TITLE = "Logs";

/** What the page says with nothing to show. */
export const CHAPTER_LOGS_COPY = {
  empty: "Nothing has been logged yet.",
  filteredEmpty: "Nothing matches these filters.",
  loadError: "Couldn't load the logs.",
  more: "Show older",
} as const;

/**
 * What each logged action did, as the words after the actor's name
 * ("Paul **updated the chapter profile**"). An action not listed here reads
 * as its key with the underscores taken out, so a new writer never draws a
 * raw key.
 */
const ACTION_PHRASES: Readonly<Record<string, string>> = {
  chapter_config_updated: "updated chapter settings",
  chapter_profile_updated: "updated the chapter profile",
  chapter_logo_updated: "updated the chapter logo",
  chapter_logo_removed: "removed the chapter logo",
  chapter_custom_field_created: "added a profile field",
  chapter_custom_field_updated: "edited a profile field",
  chapter_custom_field_deleted: "removed a profile field",
  chapter_custom_role_created: "added a role",
  chapter_custom_role_updated: "edited a role",
  chapter_custom_role_deleted: "removed a role",
  role_created: "added a role",
  role_updated: "edited a role",
  role_deleted: "removed a role",
  role_self_joined: "joined a role",
  role_self_left: "left a role",
  role_tier_created: "added a tier",
  role_tier_updated: "edited a tier",
  role_tier_deleted: "removed a tier",
  role_tiers_reordered: "reordered the tiers",
  roles_reordered: "reordered roles",
  // The Google account a role hands on with itself (#6598).
  role_email_set: "set a role's email",
  role_email_removed: "removed a role's email",
  chapter_group_created: "added a group",
  // A manual group's edit, before #6290 removed them; kept as it was so
  // those rows still say what happened.
  chapter_group_updated: "edited a group",
  chapter_group_members_set: "changed who is in a group",
  chapter_group_deleted: "removed a group",
  // A pledge class's, class year's or major's ping switch or color (#6317).
  chapter_group_mention_updated:
    "changed who can @mention a class, class year or major",
  chapter_group_color_updated:
    "changed the color of a class, class year or major",
  member_removed: "removed a member",
  member_profile_corrected: "edited a member's profile",
  // The build of the apps a member gets (#7336).
  member_release_ring_set: "changed the app version of a member",
  // Chat timeouts (#6006).
  member_timed_out: "timed out a member",
  member_timeout_lifted: "lifted a member's timeout",
  // Chat mutes (#6334).
  member_muted: "muted a member",
  member_unmuted: "unmuted a member",
  // A member renaming themselves (#5801).
  member_renamed: "changed their name",
  // A member setting their own More details (#581): which fields, never values.
  member_custom_fields_updated: "updated their profile details",
  presidency_transferred: "handed over the presidency",
  presidency_claimed: "claimed the presidency",
  president_orphaned: "left the chapter without a president",
  ai_settings_updated: "changed the AI settings",
  chapter_goals_updated: "changed the chapter's goals",
  // Who can open each folder in Google Drive (#6598).
  drive_access_on: "turned on Access in Drive follows Frapp",
  drive_access_off: "turned off Access in Drive follows Frapp",
};

/**
 * The words for an action when the line names who or what it was about
 * (#5817): "Paul **handed the presidency to** Ethan", "Ethan **joined**
 * Intramurals", where {@link ACTION_PHRASES} would read "handed over the
 * presidency Ethan". Used only with a subject; without one the plain phrase
 * reads on its own.
 */
const PHRASES_BEFORE_A_NAME: Readonly<Record<string, string>> = {
  role_self_joined: "joined",
  role_self_left: "left",
  role_email_set: "set the email of",
  role_email_removed: "removed the email of",
  member_removed: "removed",
  member_profile_corrected: "edited the profile of",
  member_release_ring_set: "changed the app version of",
  member_timed_out: "timed out",
  member_timeout_lifted: "lifted the timeout on",
  presidency_transferred: "handed the presidency to",
  chapter_group_mention_updated: "changed who can @mention",
  chapter_group_color_updated: "changed the color of",
};

/**
 * Actions a member only ever takes on themselves, so a row's member target is
 * its actor and names no one else (#5817): the API skips resolving them.
 */
export const CHAPTER_LOG_SELF_ACTIONS: readonly string[] = [
  "member_renamed",
  "member_custom_fields_updated",
];

/**
 * Keys whose words are not the key's own. The chapter AI switch keyed
 * `nudges` governs only asking for more time on a task since the nudge cards
 * went (#8258), so its audit lines name it as Settings does; a role's
 * switches are named as its page names them (#8816).
 */
const KEY_WORDS: Readonly<Record<string, string>> = {
  nudges: "more time on tasks",
  self_assignable: "non-chapter business",
  ...Object.fromEntries(
    ROLE_AREAS.map((area) => [
      ROLE_AREA_FIELDS[area],
      ROLE_INCLUSION_COPY.rows[area].toLowerCase(),
    ]),
  ),
};

/** `accent_color` → `accent color`: a key as words, never as a key. */
export function keyAsWords(key: string): string {
  return KEY_WORDS[key] ?? key.replace(/[_-]+/g, " ").trim();
}

/**
 * What an action did, as words: "updated the chapter profile". With
 * `beforeAName`, the words that read before the member the line names
 * ("handed the presidency to"), where the action has them.
 */
export function chapterLogPhrase(
  action: string,
  options?: { beforeAName?: boolean },
): string {
  if (options?.beforeAName) {
    const before = PHRASES_BEFORE_A_NAME[action];
    if (before) return before;
  }
  return ACTION_PHRASES[action] ?? keyAsWords(action);
}

/**
 * The kinds the Filter menu offers, in its order, each with the actions it
 * holds. The API filters by these (`GET /v1/audit-log?kind=`), so a kind
 * means the same rows on both apps. An action no kind lists still shows under
 * "Any kind".
 */
export const CHAPTER_LOG_KINDS = [
  {
    value: "roles",
    label: "Roles",
    actions: [
      "role_created",
      "role_updated",
      "role_deleted",
      "role_self_joined",
      "role_self_left",
      "chapter_custom_role_created",
      "chapter_custom_role_updated",
      "chapter_custom_role_deleted",
      "role_tier_created",
      "role_tier_updated",
      "role_tier_deleted",
      "role_tiers_reordered",
      "roles_reordered",
      "role_email_set",
      "role_email_removed",
      // Manual groups are gone (#6290); their old rows stay findable under
      // Roles, the page that held them, rather than under "Any kind" only.
      "chapter_group_created",
      "chapter_group_updated",
      "chapter_group_members_set",
      "chapter_group_deleted",
      // A pledge class's, class year's or major's ping or color (#6317),
      // set from the Pledge class page under Roles.
      "chapter_group_mention_updated",
      "chapter_group_color_updated",
    ],
  },
  {
    value: "members",
    label: "Members",
    actions: [
      "member_removed",
      "member_profile_corrected",
      "member_release_ring_set",
      "member_timed_out",
      "member_timeout_lifted",
      "member_muted",
      "member_unmuted",
      "member_renamed",
      "member_custom_fields_updated",
      "presidency_transferred",
      "presidency_claimed",
      "president_orphaned",
    ],
  },
  {
    value: "settings",
    label: "Chapter settings",
    actions: [
      "chapter_config_updated",
      "chapter_profile_updated",
      "chapter_logo_updated",
      "chapter_logo_removed",
      "chapter_custom_field_created",
      "chapter_custom_field_updated",
      "chapter_custom_field_deleted",
      "chapter_goals_updated",
      "ai_settings_updated",
      "drive_access_on",
      "drive_access_off",
    ],
  },
] as const satisfies readonly {
  value: string;
  label: string;
  actions: readonly string[];
}[];

export type ChapterLogKind = (typeof CHAPTER_LOG_KINDS)[number]["value"];

export const CHAPTER_LOG_KIND_VALUES: readonly ChapterLogKind[] =
  CHAPTER_LOG_KINDS.map((kind) => kind.value);

/** The actions a kind holds, or `null` for an unknown kind. */
export function chapterLogKindActions(kind: string): readonly string[] | null {
  return CHAPTER_LOG_KINDS.find((k) => k.value === kind)?.actions ?? null;
}

/** The Filter menu's time windows, newest first. */
export const CHAPTER_LOG_WINDOWS = [
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
] as const;

/** The ISO instant a window starts at, counted back from `now`. */
export function chapterLogWindowStart(
  window: string,
  now: Date = new Date(),
): string | undefined {
  const found = CHAPTER_LOG_WINDOWS.find((w) => w.value === window);
  if (!found) return undefined;
  return new Date(now.getTime() - found.days * 86_400_000).toISOString();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_VALUE_LENGTH = 60;
/** A diff key that holds ids: `user_id`, `president_member_id`, `role_ids`. */
const ID_KEY = /(^|_)ids?$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Keys a writer records as a plain value a reader should see as it is, not
 * a from → to change: a moderation entry's channel and length.
 */
const DETAIL_KEYS: ReadonlySet<string> = new Set(["channel", "duration"]);

/** A `{ from, to }` pair, the shape most writers record a field in. */

function asChange(value: unknown): { from: unknown; to: unknown } | null {
  if (!isPlainObject(value) || !("from" in value) || !("to" in value)) {
    return null;
  }
  return { from: value.from, to: value.to };
}

function nameOf(value: unknown): string | null {
  if (!isPlainObject(value)) return null;
  for (const key of ["name", "label", "title"]) {
    const v = value[key];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

/**
 * The thing an entry is about, when the row records its name: the role,
 * tier, group or field that was added, removed or renamed ("On Campus").
 * `null` when the row names nothing, such as a settings change.
 */
export function chapterLogSubject(
  diff: Record<string, unknown>,
): string | null {
  // The role a join, leave or edit was about, as its writer recorded the
  // name (#5817).
  const roleName = diff.role_name;
  if (typeof roleName === "string" && roleName.trim() !== "") {
    return roleName.trim();
  }
  // The pledge class, class year or major a ping or color change was about,
  // as its writer recorded the name (#6317).
  const groupName = diff.group_name;
  if (typeof groupName === "string" && groupName.trim() !== "") {
    return groupName.trim();
  }
  // A whole record added or removed: `{ role: { from: null, to: {...} } }`.
  for (const value of Object.values(diff)) {
    const change = asChange(value);
    if (!change) continue;
    const name = nameOf(change.to) ?? nameOf(change.from);
    if (name) return name;
  }
  return null;
}

/** A recorded value as words, or `null` when it can't be shown to a person. */
function valueAsWords(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    // An id or a storage path means nothing to a reader.
    if (UUID.test(value) || /^[\w-]+(\/[\w.-]+){2,}$/.test(value)) return null;
    return value.length > MAX_VALUE_LENGTH
      ? `${value.slice(0, MAX_VALUE_LENGTH - 1)}…`
      : value;
  }
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
    if (value.some((v) => UUID.test(v))) return null;
    const joined = value.join(", ");
    return joined.length > MAX_VALUE_LENGTH
      ? `${joined.slice(0, MAX_VALUE_LENGTH - 1)}…`
      : joined || "none";
  }
  return null;
}

export type ChapterLogChange = {
  field: string;
  /** The words for what it was, or `null` when it can't be shown. */
  from: string | null;
  to: string | null;
};

/**
 * The fields an entry changed, each as words: "name: Non-Brothers →
 * Non-Brothers/PNMs". A field whose values are records or paths is named
 * with no values, so a reader still sees what moved. A field keyed as ids
 * (`member_id`) is left out, and so is a whole record added or removed (its
 * name is the subject).
 */
export function chapterLogChanges(
  diff: Record<string, unknown>,
): ChapterLogChange[] {
  const changes: ChapterLogChange[] = [];
  for (const [key, value] of Object.entries(diff)) {
    // A moderation entry's channel and length (#6006, #6334), recorded as
    // plain words: "channel: #general", "duration: 1 hour".
    if (DETAIL_KEYS.has(key)) {
      if (typeof value === "string" && value.trim() !== "") {
        changes.push({
          field: `${keyAsWords(key)}: ${value.trim()}`,
          from: null,
          to: null,
        });
      }
      continue;
    }
    // A field that holds ids (`member_id`, `president_member_id`) names
    // nothing a reader knows: "member id" would read as noise.
    if (ID_KEY.test(key)) continue;
    const change = asChange(value);
    if (!change) {
      // `{ added, removed }` on a permissions change (#2599).
      if (isPlainObject(value) && ("added" in value || "removed" in value)) {
        changes.push({ field: keyAsWords(key), from: null, to: null });
      }
      continue;
    }
    if (isPlainObject(change.to) || isPlainObject(change.from)) {
      if (change.from === null || change.to === null) continue;
      changes.push({ field: keyAsWords(key), from: null, to: null });
      continue;
    }
    const from = valueAsWords(change.from);
    const to = valueAsWords(change.to);
    changes.push({
      field: keyAsWords(key),
      from: from !== null && to !== null ? from : null,
      to: from !== null && to !== null ? to : null,
    });
  }
  return changes;
}

/** One change as a line: "name: Old → New", or the field alone. */
export function chapterLogChangeText(change: ChapterLogChange): string {
  return change.from !== null && change.to !== null
    ? `${change.field}: ${change.from} → ${change.to}`
    : change.field;
}

/**
 * The member an entry is about, when its diff records their `users.id`
 * (`member_removed`, `member_profile_corrected`, the incoming President of
 * `presidency_transferred`, a chat timeout): the user id to resolve to a
 * name. `null` otherwise, and for an entry about its own actor, whose phrase
 * already says "their". Rows that record only a `chapter_members` id are
 * named by the API's `target_label` instead (#5817).
 */
export function chapterLogTargetUserId(entry: {
  actor_user_id?: string | null;
  diff: Record<string, unknown>;
}): string | null {
  const fromDiff = entry.diff.user_id;
  if (typeof fromDiff !== "string" || !UUID.test(fromDiff)) return null;
  return fromDiff === entry.actor_user_id ? null : fromDiff;
}
