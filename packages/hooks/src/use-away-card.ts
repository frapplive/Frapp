import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useMutation } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import { channelPreviewLine } from "@repo/chat-core/channel-preview";
import { isBetweenChapters, isDirectChannel } from "@repo/validation";
import {
  AWAY_ROWS_MAX,
  AWAY_SUMMARY_EVENT,
  announcementChannelIds,
  awayLines,
  awayRows,
  awaySinceLabel,
  awaySummarySkip,
  type AwayLine,
  type AwayRow,
  type AwaySummaryRead,
} from "./away-updates";
import {
  countsLookUnread,
  sidebarMutedChannelIds,
  sidebarUnreadCounts,
} from "./channel-sidebar";
import { resolveAuthorLabel, resolveAuthorName } from "./display-names";
import { useAiConsent } from "./use-ai";
import { useAiSurfaces } from "./use-ai-surfaces";
import type { AwayStretch, AwayStretchHold } from "./use-away-stretch";
import {
  useAllChannels,
  useAllLatest,
  useAllLevels,
  useAllUnread,
} from "./shared-conversations";
import { useFrappClient } from "./use-frapp-client";
import { useMemberDisplayNames } from "./use-members";
import { useNowDate } from "./use-now";
import { useViewerUserId } from "./use-user";

/**
 * How old a read may be and still speak for the return: the first screen's
 * reads land moments before the stretch is found. An older one is from
 * before the absence, says nothing is new, and would end the card.
 */
const READ_SLACK_MS = 60_000;

type Send = (
  name: string,
  properties: Record<string, string | number | boolean | null>,
) => void;

export type AwayCardShows =
  /** The summary is being made: the card stands at its full size. */
  | { kind: "loading" }
  | {
      kind: "lines";
      lines: readonly AwayLine[];
      /** What Report this sends; null once reported. */
      report: { summaryId: string; receipt: string | null } | null;
    }
  /** Each channel's last message: no summary, or none came. */
  | { kind: "plain"; rows: readonly AwayRow[] };

export interface AwayCardModel {
  /** "since yesterday 9:40 PM". */
  since: string;
  shows: AwayCardShows;
  close: () => void;
  /** A line was opened: it leaves and the next moves up. */
  opened: (line: AwayLine) => void;
  reported: () => void;
}

interface ChannelRow {
  id: string;
  name: string;
  type: string;
  hidden?: boolean;
}

function isFresh(read: { dataUpdatedAt: number }, stretch: AwayStretch) {
  return read.dataUpdatedAt >= stretch.at - READ_SLACK_MS;
}

/**
 * What "While you were away" shows for one stretch (#5464, #8298;
 * `spec/behavior/ai.md` § Catch me up), for web's sidebar and the phone's
 * Channels tab alike; null until it is known, and once nothing is left.
 *
 * With Frapp Intelligence on and enough new to be worth it, the card asks
 * for one summary, once per stretch, and shows its lines. In every other
 * case, a failure included, it shows the last message of up to three
 * channels. Which way it went is reported once (`AWAY_SUMMARY_EVENT`).
 *
 * A line or a channel leaves once it is opened or read, and nothing new
 * joins, so the card empties and is gone.
 *
 * Draw it only while there is a stretch: the reads behind it start with it.
 */
export function useAwayCard(input: {
  stretch: AwayStretch;
  hold: AwayStretchHold;
  /** What `useAiSurfaces` needs; `off` where AI is held back, as in a preview. */
  ai: { council: boolean; off?: boolean };
  send: Send | null | undefined;
}): AwayCardModel | null {
  const { stretch, ai } = input;
  const { change, end, claimSummary } = input.hold;
  const { at, since, ids, summary, gone } = stretch;
  const send = useRef(input.send);
  useLayoutEffect(() => {
    send.current = input.send;
  }, [input.send]);

  const viewerId = useViewerUserId();
  const now = useNowDate();
  const channelsQuery = useAllChannels();
  const unreadQuery = useAllUnread();
  const latestQuery = useAllLatest();
  const levels = useAllLevels();
  const { nameFor } = useMemberDisplayNames();
  const surfaces = useAiSurfaces({ council: ai.council });
  const consented = useAiConsent().data?.answer === "yes";
  const { mutateAsync: summarize } = useAwaySummary();

  const unread = useMemo(() => sidebarUnreadCounts(unreadQuery), [unreadQuery]);
  const muted = useMemo(() => sidebarMutedChannelIds(levels), [levels]);
  const channels = useMemo(
    () =>
      Array.isArray(channelsQuery.data)
        ? (channelsQuery.data as ChannelRow[]).filter(
            (channel) => !isDirectChannel(channel) && !channel.hidden,
          )
        : null,
    [channelsQuery.data],
  );

  // The counts the app kept from before the absence are read again.
  const { refetch: rereadUnread } = unreadQuery;
  const { refetch: rereadLatest } = latestQuery;
  const staleUnread = !isFresh(unreadQuery, stretch);
  const staleLatest = !isFresh(latestQuery, stretch);
  useEffect(() => {
    if (staleUnread) void rereadUnread({ cancelRefetch: false });
  }, [at, staleUnread, rereadUnread]);
  useEffect(() => {
    if (staleLatest) void rereadLatest({ cancelRefetch: false });
  }, [at, staleLatest, rereadLatest]);

  /** Every channel with something new, once the reads can say. */
  const news = useMemo(() => {
    if (!channels || !unread || !latestQuery.data) return null;
    if (staleUnread || staleLatest || levels.isPending) return null;
    const latest = new Map(
      latestQuery.data.map((row) => [row.channel_id, row]),
    );
    return awayRows({
      channels,
      unread,
      announcementIds: announcementChannelIds(channelsQuery.data),
      mutedIds: muted,
      latestAt: new Map(
        latestQuery.data.map((row) => [row.channel_id, row.created_at]),
      ),
      since,
      previewOf: (channelId) => {
        const message = latest.get(channelId);
        return message
          ? channelPreviewLine(message, {
              isOneToOne: false,
              viewerId,
              nameOf: (author) => resolveAuthorName(author, nameFor),
              fallbackLabel: (author) =>
                resolveAuthorLabel(author, nameFor, null),
            })
          : null;
      },
    });
  }, [
    channels,
    channelsQuery.data,
    unread,
    latestQuery.data,
    staleUnread,
    staleLatest,
    levels.isPending,
    muted,
    since,
    viewerId,
    nameFor,
  ]);

  // The first rows settle what the card is about, and whether to ask.
  useEffect(() => {
    if (summary.state !== "undecided" || !news || !channels) return;
    if (news.length === 0) return end(at);
    if (!ai.off && !surfaces.ready) return;
    if (!claimSummary(at)) return;
    const unreadCount = news.reduce((sum, row) => sum + row.unread, 0);
    const settled = (outcome: string, reason: string | null, lines: number) =>
      send.current?.(AWAY_SUMMARY_EVENT, {
        outcome,
        reason,
        line_count: lines,
        unread_count: unreadCount,
      });
    // Frapp Intelligence never reads what is between chapters, so only the
    // chapter's own unread can make a summary worth asking for.
    const own = new Set(
      channels
        .filter((channel) => !isBetweenChapters(channel))
        .map((channel) => channel.id),
    );
    const skip = awaySummarySkip({
      available: !ai.off && surfaces.catchUp,
      consented,
      unread: news.reduce(
        (sum, row) => (own.has(row.channelId) ? sum + row.unread : sum),
        0,
      ),
    });
    change(at, (current) => ({
      ...current,
      ids: new Set(news.slice(0, AWAY_ROWS_MAX).map((row) => row.channelId)),
      summary: { state: skip ? "none" : "asking" },
    }));
    if (skip) return settled("not_asked", skip, 0);
    const plain = () =>
      change(at, (current) => ({ ...current, summary: { state: "none" } }));
    summarize(new Date(since).toISOString()).then(
      (read) => {
        const lines =
          read.status === "summarized" ? awayLines(read.points, channels) : [];
        settled(read.status, read.reason, lines.length);
        if (lines.length === 0) return plain();
        change(at, (current) => ({
          ...current,
          summary: {
            state: "lines",
            lines,
            summaryId: read.summary_id,
            receipt: read.report_receipt,
          },
        }));
      },
      () => {
        settled("failed", null, 0);
        plain();
      },
    );
  }, [
    summary.state,
    news,
    channels,
    ai.off,
    surfaces.ready,
    surfaces.catchUp,
    consented,
    at,
    since,
    change,
    end,
    claimSummary,
    summarize,
  ]);

  // A channel that was read takes its lines with it, for good: a message
  // that comes in afterwards is no part of the time away. Read is nothing
  // unread and no mention, which a thread's reply can leave on its own; a
  // channel the counts don't have says nothing (another chapter's counts,
  // for the moment a switch takes).
  useEffect(() => {
    if (summary.state !== "lines" || !unread) return;
    const read = summary.lines.filter((line) => {
      const counts = unread.get(line.channelId);
      return (
        !gone.has(line.key) &&
        counts !== undefined &&
        !countsLookUnread(false, counts, false)
      );
    });
    if (read.length === 0) return;
    change(at, (current) => ({
      ...current,
      gone: new Set([...current.gone, ...read.map((line) => line.key)]),
    }));
  }, [summary, unread, gone, at, change]);

  const shows = useMemo((): AwayCardShows | null => {
    if (summary.state === "undecided") return null;
    if (summary.state === "asking") return { kind: "loading" };
    if (summary.state === "none") {
      return news
        ? {
            kind: "plain",
            rows: news.filter((row) => ids?.has(row.channelId)),
          }
        : null;
    }
    return {
      kind: "lines",
      lines: summary.lines.filter((line) => !gone.has(line.key)),
      report:
        summary.summaryId && !stretch.reported
          ? { summaryId: summary.summaryId, receipt: summary.receipt }
          : null,
    };
  }, [summary, news, ids, gone, stretch.reported]);

  const empty =
    (shows?.kind === "plain" && shows.rows.length === 0) ||
    (shows?.kind === "lines" && shows.lines.length === 0);
  useEffect(() => {
    if (empty) end(at);
  }, [empty, end, at]);

  const close = useCallback(() => end(at), [end, at]);
  const opened = useCallback(
    (line: AwayLine) =>
      change(at, (current) => ({
        ...current,
        gone: new Set([...current.gone, line.key]),
      })),
    [change, at],
  );
  const reported = useCallback(
    () => change(at, (current) => ({ ...current, reported: true })),
    [change, at],
  );

  if (!shows || empty) return null;
  return {
    since: awaySinceLabel(since, now.getTime()),
    shows,
    close,
    opened,
    reported,
  };
}

/**
 * `POST /v1/ai/away-summary`. Its answer is held with the stretch and
 * nowhere else: a summary is never kept, in the query cache or on the
 * device.
 */
function useAwaySummary() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["ai", "away-summary"],
    // Asked once: a second try would be a second model call, and the card
    // has the last messages to show instead. Offline, it fails at once.
    retry: false,
    networkMode: "always",
    gcTime: 0,
    mutationFn: async (since: string): Promise<AwaySummaryRead> => {
      const result = await client.POST("/v1/ai/away-summary", {
        body: { since },
      });
      throwUnlessOk(result);
      if (!result.data) throw new Error("The summary route returned no body.");
      return result.data;
    },
  });
}
