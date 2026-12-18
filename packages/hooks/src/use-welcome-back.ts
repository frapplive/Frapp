"use client";

import { useMemo } from "react";
import { announcementsChannelOf } from "./chapter-chat-model";
import type { HouseInput } from "@repo/validation/house-layout";
import type { CameWithYou } from "@repo/validation";
import { houseInputFrom, useHouse } from "./use-house";
import { useCurrentChapter } from "./use-chapters";
import {
  useChannelLatestMessages,
  useChannelUnreadCounts,
  useChannels,
} from "./use-chat";
import { useEvents } from "./use-events";
import { landingChannelId, type LandingChannel } from "./landing-channel";
import { useActiveChapterId } from "./use-frapp-client";
import { useNotificationPreferences } from "./use-notifications";
import { useTasks } from "./use-tasks";
import { currentUserIdOf, useCurrentUser } from "./use-user";
import { useSignedInDevices } from "./signed-in-devices";
import {
  awaySince,
  catchUpRows,
  daysAway,
  isLongAway,
  newFacesSince,
  whatCameWithYou,
  type CatchUpRow,
} from "./welcome-back";

/** The first line of a message, short enough for "Latest: …". */
function headline(content: string | null | undefined): string | null {
  const line = content?.split("\n").find((each) => each.trim())?.trim();
  if (!line) return null;
  return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
}

export type WelcomeBackData = {
  /** The account and chapter are read: the screen can draw. */
  ready: boolean;
  userId: string | null;
  name: string | null;
  chapter: {
    name: string;
    university: string | null;
    branding?: Record<string, unknown> | null;
  };
  houseInput: HouseInput | null;
  /** What came with the member, said as one sentence. */
  cameWithYou: CameWithYou[];
  away: { days: number; newFaces: number } | null;
  rows: CatchUpRow[];
  /** The announcements channel, for Catch me up; null when there is none. */
  announcementsId: string | null;
  /**
   * The channel Continue opens, where the signed-in card waits: the
   * chapter's landing channel (`landingChannelId`; a new device has no last
   * channel, so the default, else `#general`, …). Null with no channel.
   */
  landingId: string | null;
};

/**
 * Everything Welcome back draws (Cutover 4.6, #6564), from reads both apps
 * already make for the chapter that is opening: the account, the chapter,
 * its house, the devices list (how long away), the channels with their
 * unread counts and latest messages, the events and the viewer's tasks.
 * One home, so web's and the phone's screens can't count differently.
 */
export function useWelcomeBackData(now: Date = new Date()): WelcomeBackData {
  const chapterId = useActiveChapterId();
  const me = useCurrentUser();
  const chapter = useCurrentChapter();
  const house = useHouse();
  const devices = useSignedInDevices();
  const channels = useChannels();
  const unread = useChannelUnreadCounts();
  const latest = useChannelLatestMessages();
  const events = useEvents();
  const tasks = useTasks();
  const preferences = useNotificationPreferences(chapterId ?? "");

  const user = me.data as
    | { display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const userId = currentUserIdOf(me.data);
  const chapterRow = chapter.data as
    | {
        name?: string | null;
        university?: string | null;
        branding?: Record<string, unknown> | null;
      }
    | undefined;

  const since = awaySince(devices.data);
  const days = daysAway(since, now);
  const longAway = isLongAway(days);
  const away =
    longAway && days !== null
      ? {
          days,
          newFaces: house.data
            ? newFacesSince(
                house.data.members,
                since,
                house.data.viewer_member_id,
              )
            : 0,
        }
      : null;

  const channelList = Array.isArray(channels.data)
    ? (channels.data as { id: string; name: string; type: string; is_read_only?: boolean | null }[])
    : [];
  const announcements = announcementsChannelOf(channelList) ?? null;
  const announcementsUnread = announcements
    ? (unread.data?.find((row) => row.channel_id === announcements.id)
        ?.unread_count ?? 0)
    : 0;
  const announcementsLatest = announcements
    ? headline(
        (latest.data as { channel_id: string; content: string }[] | undefined)
          ?.find((row) => row.channel_id === announcements.id)?.content,
      )
    : null;

  const seenAt = away ? since : null;
  const houseInput = useMemo(
    () => (house.data ? houseInputFrom(house.data, { seenAt }) : null),
    [house.data, seenAt],
  );

  return {
    ready: me.data !== undefined && chapter.data !== undefined,
    userId,
    name: user?.display_name ?? null,
    chapter: {
      name: chapterRow?.name ?? "",
      university: chapterRow?.university ?? null,
      branding: chapterRow?.branding ?? null,
    },
    houseInput,
    cameWithYou: whatCameWithYou({
      name: user?.display_name,
      photo: user?.avatar_url,
      channelCount: channelList.length,
      hasSettings: preferences.data !== undefined,
    }),
    away,
    rows: away
      ? catchUpRows({
          announcements: announcements
            ? { unread: announcementsUnread, latest: announcementsLatest }
            : null,
          events: events.data,
          tasks: tasks.data,
          viewerUserId: userId,
          now,
        })
      : [],
    announcementsId: announcements?.id ?? null,
    landingId: landingChannelId(channelList as LandingChannel[], null),
  };
}
