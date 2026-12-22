import { CHANNEL_SETTINGS_COPY, sameChannelAccessList } from "@repo/validation";

/**
 * Reading a channel's who-can-see and who-can-post lists (#3722), shared by
 * web's Chat settings and the phone's Channel settings (#3702, #6031), so the two
 * say the same thing about the same list.
 */

/** One thing a list can name, as `GET /v1/channels/access-options` serves it. */
export type ChannelAccessOption = {
  entry: string;
  /** `tier`, `role` or `group` (#4076). */
  kind: string;
  id: string;
  name: string;
  color: string | null;
  tier_id: string | null;
  user_ids: readonly string[];
  /**
   * A role the chapter never assigns by hand (Everyone, #4191), or a pledge
   * class or class year nobody is in yet (#4076): kept so a list that names
   * it still reads, never offered to add.
   */
  hidden?: boolean;
};

/** The two questions a channel answers. */
export type ChannelAccessQuestion = "see" | "post";

/**
 * Only a pledge class's automatic list can open a channel (a class year or a
 * major never does, `groupKindOpensChannels`), and manual groups are gone
 * (#6290), so the `group` kind reads as what it is now (#6317).
 */
const KIND_HEADINGS: Record<string, string> = {
  tier: "Tiers",
  role: "Roles",
  group: "Pledge classes",
  user: "People",
};

const KIND_WORDS: Record<string, string> = {
  tier: "tier",
  role: "role",
  group: "pledge class",
  user: "person",
};

/**
 * One of a kind, in a sentence: "Find a tier, role or pledge class". A kind
 * this build doesn't know reads as its own name.
 */
export function channelAccessKindWord(kind: string): string {
  return KIND_WORDS[kind] ?? kind.toLowerCase();
}

/** "tier, role or pledge class": kinds read as alternatives, in list order. */
export function channelAccessKindsPhrase(kinds: readonly string[]): string {
  const words = [...new Set(kinds)]
    .sort(compareChannelAccessKinds)
    .map(channelAccessKindWord);
  if (words.length <= 1) return words[0] ?? "tier or role";
  return `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
}

/**
 * "tier, role or pledge class": the kinds these options hold, for a sentence
 * that asks for one, so a chapter with no pledge classes reads "tier or role".
 */
export function channelAccessOptionsPhrase(
  options: readonly Pick<ChannelAccessOption, "kind">[],
): string {
  return channelAccessKindsPhrase(options.map((option) => option.kind));
}

/** Why an empty chosen list is refused, naming what the lists can hold. */
export function channelAccessIncompleteLine(
  options: readonly Pick<ChannelAccessOption, "kind">[],
): string {
  return CHANNEL_SETTINGS_COPY.accessIncomplete(
    channelAccessOptionsPhrase(options),
  );
}

const KIND_ORDER = ["tier", "role", "group", "user"];

/**
 * A kind's heading in a picker. A kind this build doesn't know (a newer
 * API's) still shows, under its own name, so a new kind needs no change here.
 */
export function channelAccessKindHeading(kind: string): string {
  return KIND_HEADINGS[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** Tiers first, then roles, then groups, then any kind a newer API adds. */
export function compareChannelAccessKinds(a: string, b: string): number {
  const rank = (kind: string) =>
    KIND_ORDER.indexOf(kind) + 1 || KIND_ORDER.length + 1;
  return rank(a) - rank(b);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

/**
 * Parses `GET /v1/channels/access-options`. A row without an entry, kind, id
 * or name is dropped; the rest keep the server's order.
 */
export function selectChannelAccessOptions(
  data: unknown,
): ChannelAccessOption[] {
  if (!Array.isArray(data)) return [];
  return data.filter(isRecord).flatMap((row): ChannelAccessOption[] => {
    const { entry, kind, id, name } = row;
    if (
      typeof entry !== "string" ||
      typeof kind !== "string" ||
      typeof id !== "string" ||
      typeof name !== "string"
    ) {
      return [];
    }
    return [
      {
        entry,
        kind,
        id,
        name,
        color: typeof row.color === "string" ? row.color : null,
        tier_id: typeof row.tier_id === "string" ? row.tier_id : null,
        user_ids: Array.isArray(row.user_ids)
          ? row.user_ids.filter(
              (value): value is string => typeof value === "string",
            )
          : [],
        ...(row.hidden === true ? { hidden: true } : {}),
      },
    ];
  });
}

/** Everyone a list reaches, each counted once. */
export function channelAccessReach(
  list: readonly string[],
  options: readonly ChannelAccessOption[],
): number {
  const byEntry = new Map(options.map((option) => [option.entry, option]));
  const users = new Set<string>();
  for (const entry of list) {
    if (entry.startsWith("user:")) {
      const userId = entry.slice("user:".length);
      if (userId) users.add(userId);
      continue;
    }
    for (const userId of byEntry.get(entry)?.user_ids ?? []) users.add(userId);
  }
  return users.size;
}

/**
 * The two answers each question offers, in the same words on both apps.
 * Paul, 2026-11-30: a channel is open to everyone unless it is protected, and
 * a protected one is seen only by the roles picked, so the switch says that
 * rather than a bare "Everyone" / "Chosen roles".
 */
export const CHANNEL_ACCESS_MODE_LABELS: Record<
  ChannelAccessQuestion,
  { everyone: string; chosen: string }
> = {
  see: { everyone: "Open to everyone", chosen: "Only chosen roles" },
  post: { everyone: "Everyone who can see it", chosen: "Only chosen roles" },
};

/** "1 person", "14 people". */
export function peopleCount(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

/**
 * Everyone in the chapter, each counted once: every member holds the hidden
 * Everyone role (#4191), so the options together name the whole chapter.
 */
export function channelAccessChapterReach(
  options: readonly ChannelAccessOption[],
): number {
  return channelAccessReach(
    options.map((option) => option.entry),
    options,
  );
}

/**
 * The line under a Who can see or Who can post switch, on both apps: who the
 * answer reaches, in people and in words ("30 people · the whole chapter,
 * alumni included", "9 people · nobody else sees it. The President always
 * can."). A document passes its own sentences (#5216): what the open choice
 * means there, and who passes every list. `addVerb` is how the app adds an
 * entry: web's Add menu, the phone's ticks.
 */
export function channelAccessSummaryLine(
  question: ChannelAccessQuestion,
  value: readonly string[] | null,
  options: readonly ChannelAccessOption[],
  optionsReady: boolean,
  lines: { everyone?: string; always?: string; addVerb?: "Add" | "Pick" } = {},
): string {
  const always = lines.always ?? "The President always can.";
  if (value === null) {
    if (lines.everyone) return lines.everyone;
    if (question === "post") return "Everyone who can see it can post.";
    return optionsReady
      ? `${peopleCount(channelAccessChapterReach(options))} · the whole chapter, alumni included.`
      : "The whole chapter, alumni included.";
  }
  if (value.length === 0) {
    const verb = question === "see" ? "see it" : "post";
    return `${lines.addVerb ?? "Add"} a ${channelAccessOptionsPhrase(options)}. Until you do, only the President can ${verb}.`;
  }
  const nobodyElse = question === "see" ? "sees it" : "posts";
  return optionsReady
    ? `${peopleCount(channelAccessReach(value, options))} · nobody else ${nobodyElse}. ${always}`
    : always;
}

/**
 * A channel's two answers in one line, for its row in Chat settings: "Open:
 * everyone sees and posts", "Only Exec, Officers" or "Only Actives ·
 * Officers post", naming roles rather than counting them.
 */
export function channelAccessRowLine(
  see: readonly string[] | null,
  post: readonly string[] | null,
  options: readonly ChannelAccessOption[],
): string {
  if (see === null && post === null) return "Open: everyone sees and posts";
  const seen =
    see === null
      ? "Open"
      : see.length === 0
        ? "Only the President"
        : `Only ${describeChannelAccess(see, "see", options)}`;
  if (post === null) return seen;
  const posters =
    post.length === 0
      ? "only the President posts"
      : `${describeChannelAccess(post, "post", options)} post`;
  return `${seen} · ${posters}`;
}

/**
 * How a list reads in one line, for a settings row's value: "Open to
 * everyone", "Everyone who can see it", or the names it holds.
 */
export function describeChannelAccess(
  list: readonly string[] | null | undefined,
  question: ChannelAccessQuestion,
  options: readonly ChannelAccessOption[],
): string {
  if (list == null) return CHANNEL_ACCESS_MODE_LABELS[question].everyone;
  if (list.length === 0) return "Only the President";
  const byEntry = new Map(options.map((option) => [option.entry, option]));
  return list
    .map((entry) => byEntry.get(entry)?.name ?? "A removed role")
    .join(", ");
}

/** Whether a channel's two lists equal its category's (it "matches" and follows it). */
export function matchesCategoryAccess(
  see: readonly string[] | null,
  post: readonly string[] | null,
  category:
    | {
        who_can_see?: readonly string[] | null;
        who_can_post?: readonly string[] | null;
      }
    | null
    | undefined,
): boolean {
  if (!category) return false;
  return (
    sameChannelAccessList(see, category.who_can_see ?? null) &&
    sameChannelAccessList(post, category.who_can_post ?? null)
  );
}

/** A chosen list with nothing on it: the API refuses it, so a form does. */
export function isEmptyChannelAccessChoice(
  list: readonly string[] | null,
): boolean {
  return list !== null && list.length === 0;
}

/** A channel row as a channel's settings read it (#6031), on either app. */
interface SettingsChannelRow {
  type: string;
  is_audit_log?: boolean | null;
  /** Absent when the API row didn't carry it (`selectChannels` on the phone). */
  who_can_see?: readonly string[] | null;
}

/**
 * Whether a channel is one Chat settings lists: DMs and group DMs are
 * members' own, not settings, on both apps.
 */
export function isSettingsChannel(channel: { type: string }): boolean {
  return channel.type !== "DM" && channel.type !== "GROUP_DM";
}

/**
 * Whether a channel's settings ask who can see and post it: public and
 * role-gated channels, not a private one (its members decide), not the audit
 * log (Frapp writes it), and only when the row carries its lists, so a row
 * from an API that left them out is never read as "everyone" and saved over.
 */
export function takesChannelAccessLists(channel: SettingsChannelRow): boolean {
  return (
    (channel.type === "PUBLIC" || channel.type === "ROLE_GATED") &&
    channel.is_audit_log !== true &&
    channel.who_can_see !== undefined
  );
}
