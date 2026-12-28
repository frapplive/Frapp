import type { components } from "@repo/api-sdk";
import { dayDelta, formatClockShort, formatDayHeading } from "@repo/formatting";
import {
  AWAY_AFTER_MS,
  AWAY_CARD_WORDS,
  AWAY_SUMMARY_MIN_MESSAGES,
  CHANNELS_HOME_WORDS,
  awaySummaryKind,
  isAnnouncementChannel,
  type AwaySummaryPointKind,
} from "@repo/validation";

/**
 * "While you were away", the card at the top of Channels on both apps
 * (#5464, #8298; `spec/behavior/ai.md` § Catch me up): its rules, worked out
 * once. `use-away-stretch.ts` says when there is time away to speak of, and
 * `use-away-card.ts` what the card shows for it.
 */

/** The most lines the card shows before "Show 2 more". */
export const AWAY_ROWS_MAX = 3;

type AwayRowKind = "mention" | "announcement" | "busy";

export interface AwayRow {
  channelId: string;
  name: string;
  kind: AwayRowKind;
  /** Mentions on a mention row; a plain unread channel carries no number. */
  mentions: number;
  /** Everything unread in it, for whether a summary is worth making. */
  unread: number;
  /** The channel's last message as the channel list draws it, or null. */
  preview: string | null;
}

/**
 * The channels with something new since the member left (#5464; Slack's
 * catch-up and Activity are the comparables): a mention first (most mentions
 * first), then the announcements channel, then the busiest. Only channels
 * the list itself has (no direct messages, which Messages carries). Without
 * a summary the card lists the first {@link AWAY_ROWS_MAX}.
 *
 * - **Since they left.** A channel counts only when its latest message is
 *   newer than `since`: unread from before the absence isn't news.
 * - **Muted stays quiet** unless the member was named in it. While the
 *   member's muting isn't known (`mutedIds` undefined), only mentions and
 *   announcements are listed, so a muted channel is never shown by mistake.
 */
export function awayRows(input: {
  channels: readonly { id: string; name: string }[];
  unread: ReadonlyMap<string, { unreadCount: number; mentionCount: number }>;
  announcementIds: ReadonlySet<string>;
  mutedIds: ReadonlySet<string> | undefined;
  /** Each channel's latest message time. */
  latestAt: ReadonlyMap<string, string>;
  since: number;
  previewOf?: (channelId: string) => string | null;
}): AwayRow[] {
  const ORDER: Record<AwayRowKind, number> = {
    mention: 0,
    announcement: 1,
    busy: 2,
  };
  const rows: AwayRow[] = [];
  for (const channel of input.channels) {
    const counts = input.unread.get(channel.id);
    if (!counts || counts.unreadCount <= 0) continue;
    const at = Date.parse(input.latestAt.get(channel.id) ?? "");
    if (Number.isNaN(at) || at <= input.since) continue;
    const mentioned = counts.mentionCount > 0;
    const kind: AwayRowKind = mentioned
      ? "mention"
      : input.announcementIds.has(channel.id)
        ? "announcement"
        : "busy";
    if (
      kind === "busy" &&
      (!input.mutedIds || input.mutedIds.has(channel.id))
    ) {
      continue;
    }
    if (kind === "announcement" && input.mutedIds?.has(channel.id)) continue;
    rows.push({
      channelId: channel.id,
      name: channel.name,
      kind,
      mentions: counts.mentionCount,
      unread: counts.unreadCount,
      preview: input.previewOf?.(channel.id) ?? null,
    });
  }
  return rows.sort(
    (a, b) =>
      ORDER[a.kind] - ORDER[b.kind] ||
      b.mentions - a.mentions ||
      b.unread - a.unread,
  );
}

/**
 * When the member was last here, so the card shows only after time away:
 * the previous visit when it was at least {@link AWAY_AFTER_MS} ago, else
 * null. A first visit has none.
 */
export function awayFrom(previous: number | null, now: number): number | null {
  if (previous === null || Number.isNaN(previous)) return null;
  return now - previous >= AWAY_AFTER_MS ? previous : null;
}

/**
 * "since 6:15 AM", "since yesterday 9:40 PM", "since Monday 9:40 PM", or
 * "since November 2" further back, in the device's own locale.
 */
export function awaySinceLabel(since: number, now: number): string {
  const at = new Date(since);
  const days = dayDelta(at, new Date(now));
  const time = formatClockShort(at);
  if (days <= 0) return `since ${time}`;
  if (days === 1) return `since yesterday ${time}`;
  if (days < 7) {
    return `since ${at.toLocaleDateString(undefined, { weekday: "long" })} ${time}`;
  }
  // Further back: the date, as a day heading writes a past day.
  return `since ${formatDayHeading(at, new Date(now)) ?? ""}`;
}

/**
 * The announcements channels in the channel list's raw read, by the shared
 * rule (`isAnnouncementChannel`): public, read-only, named for
 * announcements. The list's summaries leave `is_read_only` out, so this reads
 * the rows as served.
 */
export function announcementChannelIds(data: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(data)) return ids;
  for (const row of data as unknown[]) {
    if (!row || typeof row !== "object") continue;
    const { id, name, type, is_read_only } = row as Record<string, unknown>;
    if (
      typeof id === "string" &&
      typeof name === "string" &&
      typeof type === "string" &&
      isAnnouncementChannel({ name, type, is_read_only: is_read_only === true })
    ) {
      ids.add(id);
    }
  }
  return ids;
}

export type AwaySummaryRead = components["schemas"]["AwaySummaryDto"];

/** One line of the summary, tied to the message it came from. */
export interface AwayLine {
  /** Unique in the summary: one message can back two lines. */
  key: string;
  kind: AwaySummaryPointKind;
  text: string;
  /** "social · Jordan Park". */
  from: string;
  channelId: string;
  messageId: string;
  threadRootId: string | null;
}

/** A summary's lines, without any in a channel the list doesn't have. */
export function awayLines(
  points: AwaySummaryRead["points"],
  channels: readonly { id: string; name: string }[],
): AwayLine[] {
  const names = new Map(channels.map(({ id, name }) => [id, name]));
  return points.flatMap((point, index) => {
    const channel = names.get(point.channel_id);
    if (channel === undefined) return [];
    return [
      {
        key: `${index}.${point.message_id}`,
        kind: awaySummaryKind(point.kind),
        text: point.text,
        from: AWAY_CARD_WORDS.from(channel, point.author_name),
        channelId: point.channel_id,
        messageId: point.message_id,
        threadRootId: point.thread_root_id,
      },
    ];
  });
}

/** The lines drawn, and how many "Show 2 more" would add. */
export function shownAwayLines(
  lines: readonly AwayLine[],
  all: boolean,
): { lines: readonly AwayLine[]; more: number } {
  return {
    lines: all ? lines : lines.slice(0, AWAY_ROWS_MAX),
    more: Math.max(0, lines.length - AWAY_ROWS_MAX),
  };
}

/**
 * How each time away ended up on the card, to PostHog, once per return:
 * whether a summary was made, and if not why, so a card that keeps falling
 * back to last messages shows in the data. Counts and fixed words only,
 * never a line, a channel or a name (`spec/behavior/observability.md`
 * § Catch Me Up Telemetry).
 */
export const AWAY_SUMMARY_EVENT = "away-summary-settled";

/** Why no summary was asked for, or null to ask for one. */
export function awaySummarySkip(input: {
  /** Catch me up is on here: the server, the chapter and `ai:use`. */
  available: boolean;
  /** The member turned Frapp Intelligence on. */
  consented: boolean;
  unread: number;
}): "ai_off" | "not_turned_on" | "few_messages" | null {
  if (!input.available) return "ai_off";
  if (!input.consented) return "not_turned_on";
  return input.unread < AWAY_SUMMARY_MIN_MESSAGES ? "few_messages" : null;
}

/** Each line's symbol, by what it is about. */
export const AWAY_LINE_SYMBOL = {
  for_you: "mention",
  decision: "done",
  date: "event",
  topic: "chat",
} as const satisfies Record<AwaySummaryPointKind, string>;

/** Each channel's symbol, where there is no summary. */
export const AWAY_ROW_SYMBOL = {
  mention: "mention",
  announcement: "announcement",
  busy: "channel",
} as const satisfies Record<AwayRow["kind"], string>;

/** The line that shows the rest, or folds it; `null` with no more than fit. */
export const awayMore = (more: number, all: boolean, onPress: () => void) =>
  more > 0
    ? {
        label: all
          ? CHANNELS_HOME_WORDS.showLess
          : CHANNELS_HOME_WORDS.showMore(more),
        track: all
          ? "While you were away show less"
          : "While you were away show more",
        open: all,
        onPress,
      }
    : null;
