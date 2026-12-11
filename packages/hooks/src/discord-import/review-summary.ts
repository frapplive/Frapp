import { localIsoDate } from "@repo/formatting";
import {
  choiceIsReadOnly,
  normaliseChannelName,
  type ChannelChoice,
} from "./mapping-issues";
import type { RoleChoice, SameAsDiscordReaders } from "./role-matching";
import type {
  ImportSource,
  StagedChannel,
  StagedExport,
  StagedRole,
} from "./staged";

/**
 * The Discord import's review step, as plain logic both the legacy wizard
 * and the new Settings page read: how far back a bot import goes (#2858),
 * and what starting the import does, counted.
 */

/** How far back a bot import reads (#2858), as one-tap choices. */
export type CutoffPreset = "all" | "4y" | "2y" | "1y" | "date";

export const CUTOFF_PRESETS: readonly {
  key: CutoffPreset;
  label: string;
  years?: number;
}[] = [
  { key: "all", label: "Everything" },
  { key: "4y", label: "Last 4 years", years: 4 },
  { key: "2y", label: "Last 2 years", years: 2 },
  { key: "1y", label: "Last year", years: 1 },
  { key: "date", label: "Pick a date" },
];

/**
 * The date a preset starts from, `YYYY-MM-DD` in the viewer's own zone, or
 * empty for everything. "Pick a date" keeps whatever date is already chosen.
 */
export function presetCutoff(
  preset: CutoffPreset,
  current: string,
  today: Date = new Date(),
): string {
  if (preset === "date") return current;
  const years = CUTOFF_PRESETS.find((option) => option.key === preset)?.years;
  if (!years) return "";
  const start = new Date(today);
  start.setFullYear(start.getFullYear() - years);
  return localIsoDate(start);
}

/**
 * When a Discord server was made, read from its id: a Discord id (a
 * snowflake) carries its own creation time in its top bits, counted in
 * milliseconds from 2015-01-01. Costs no read. Null for an id that isn't one.
 */
export function discordCreatedAt(id: string | null | undefined): Date | null {
  if (!id || !/^\d{17,20}$/.test(id)) return null;
  const ms = Number(BigInt(id) >> BigInt(22)) + 1_420_070_400_000;
  return new Date(ms);
}

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});
const DAY = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** The line under the cutoff: when the server was made, and what is left out. */
export function cutoffHint(
  serverCreatedAt: Date | null,
  cutoffDay: Date | null,
): string {
  return [
    serverCreatedAt
      ? `Your server was made in ${MONTH_YEAR.format(serverCreatedAt)}.`
      : null,
    cutoffDay
      ? `Messages before ${DAY.format(cutoffDay)} are left out.`
      : "The server's whole history comes over.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The review's opening line: what is read, and that it runs in the background. */
export function reviewIntro(
  source: ImportSource,
  serverName: string | null,
  staged: Pick<StagedExport, "exportCount" | "mediaCount">,
): string {
  return [
    source === "bot"
      ? serverName
        ? `${serverName}, read by the Frapp bot.`
        : "Read by the Frapp bot."
      : `${serverName ? `${serverName}: ` : ""}${staged.exportCount} export${staged.exportCount === 1 ? "" : "s"} and ${staged.mediaCount} media file${staged.mediaCount === 1 ? "" : "s"}.`,
    "It runs in the background, so you can leave this page: its progress is on the Discord import page, and you get a notification when it finishes.",
    source === "bot" ? "A large server takes a while." : null,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ReviewSummary {
  importing: StagedChannel[];
  skipped: StagedChannel[];
  /** Skipped channels Frapp can't read. */
  unreadable: number;
  /** New read-only channels, `#name`, each name once. */
  readOnlyNames: string[];
  /** The roles starting the import creates. */
  created: string[];
  /** The Frapp roles given read access to channels imported "Same as Discord". */
  readers: string[];
}

/**
 * What starting the import does. It never puts anyone into a role: it
 * creates the new roles and lets each mapped role read the channels gated on
 * it.
 */
export function reviewSummary(
  staged: Pick<StagedExport, "channels">,
  channelChoices: Record<string, ChannelChoice>,
  roles: readonly StagedRole[],
  roleChoices: Record<string, RoleChoice>,
  readersOf: (channel: StagedChannel) => SameAsDiscordReaders | null,
): ReviewSummary {
  const importing = staged.channels.filter((channel) => {
    const action = channelChoices[channel.channelId]?.action;
    return action !== undefined && action !== "skip";
  });
  const skipped = staged.channels.filter(
    (channel) => !importing.includes(channel),
  );
  // New channels only: a merge keeps the existing channel's own setting.
  // Read-only lets only members who can post announcements post (#3697).
  // Like-named rows become one channel, so each name is listed once.
  const readOnlyNames = [
    ...new Map(
      importing.flatMap((channel) => {
        const choice = channelChoices[channel.channelId];
        if (
          choice?.action !== "create_new" ||
          !choiceIsReadOnly(channel, choice)
        ) {
          return [];
        }
        const name = choice.newName?.trim() || channel.channelName;
        return [[normaliseChannelName(name), `#${name}`] as const];
      }),
    ).values(),
  ];
  const created = [
    ...new Set(
      roles.flatMap((role) => {
        const choice = roleChoices[role.roleId];
        return choice?.action === "new" ? [choice.name.trim()] : [];
      }),
    ),
  ];
  const readers = [
    ...new Set(
      staged.channels.flatMap((channel) => {
        const choice = channelChoices[channel.channelId];
        if (
          choice?.action !== "create_new" ||
          choice.visibility !== "discord"
        ) {
          return [];
        }
        return readersOf(channel)?.roles ?? [];
      }),
    ),
  ];
  return {
    importing,
    skipped,
    unreadable: skipped.filter((channel) => channel.readable === false).length,
    readOnlyNames,
    created,
    readers,
  };
}

/** "12 private · 3 merged": only what differs from plain. */
export function importingMeta(
  channels: readonly StagedChannel[],
  choices: Record<string, ChannelChoice>,
): string | undefined {
  let locked = 0;
  let merged = 0;
  for (const channel of channels) {
    const choice = choices[channel.channelId];
    if (choice?.action === "use_existing") merged += 1;
    else if (choice?.visibility && choice.visibility !== "chapter") locked += 1;
  }
  const parts = [
    locked > 0 ? `${locked} private` : null,
    merged > 0 ? `${merged} merged` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/**
 * One imported channel: its Frapp name, whether not everyone can read it,
 * and a note only where it differs from what the step started with.
 */
export function importingRow(
  channel: StagedChannel,
  choice: ChannelChoice | undefined,
  existingNames: ReadonlyMap<string, string>,
): { name: string; locked: boolean; note: string | null } {
  const merged = choice?.action === "use_existing";
  const name = merged
    ? channel.channelName
    : choice?.newName?.trim() || channel.channelName;
  const locked =
    !merged && !!choice?.visibility && choice.visibility !== "chapter";
  let note: string | null = null;
  if (merged) {
    const target = choice?.targetChannelId
      ? existingNames.get(choice.targetChannelId)
      : undefined;
    note = target ? `into #${target}` : "merged";
  } else if (choice?.visibility === "restricted") {
    note = "restricted";
  } else if (
    choice?.visibility === "chapter" &&
    channel.privateInDiscord === true
  ) {
    note = "whole chapter";
  } else if (name !== channel.channelName) {
    note = `from #${channel.channelName}`;
  }
  return { name, locked, note };
}

export const REVIEW_WORDS = {
  cutoffTitle: "How far back should we go?",
  cutoffLine:
    "Older messages and their files are never read or stored. You can't change this once the import starts.",
  since: "Import messages from",
  sinceExample: "e.g. January 1",
  sidebarMeta:
    "Same-name ones are reused; deleting the import removes new ones once empty",
  readOnlyMeta:
    "Only members who can post announcements can post, by default the President. Change it on the channel step, or in chat admin afterwards.",
  createdMeta: "Deleting the import keeps them",
  readersMeta: "The channels imported same as Discord",
  closing:
    "Nobody is added to a role: do that in Settings → Roles afterwards. Imported messages are read-only, never notify anyone, and never count as unread. You can delete the whole import later.",
} as const;

const plural = (count: number, one: string, many = `${one}s`) =>
  count === 1 ? one : many;

/** Each summary section's title, counted. */
export const reviewTitles = {
  importing: (count: number) =>
    `Importing ${count} ${plural(count, "channel")}`,
  skipping: (count: number) => `Skipping ${count}`,
  unreadable: (count: number) => `${count} Frapp can’t read`,
  sidebar: (count: number) =>
    `${count} sidebar ${plural(count, "category", "categories")}`,
  readOnly: (count: number) => `${count} read-only ${plural(count, "channel")}`,
  created: (count: number) => `Creating ${count} ${plural(count, "role")}`,
  readers: (count: number) =>
    `${count} ${plural(count, "role")} can read private channels`,
};
