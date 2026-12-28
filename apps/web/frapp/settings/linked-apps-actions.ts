"use client";

import { useState } from "react";
import {
  CALENDAR_LINK_COPY,
  DISCORD_LINK_FAILURE_COPY,
  DISCORD_LINK_RETURN_COPY,
  GOOGLE_CALENDAR_CONNECT_COPY,
  GOOGLE_CALENDAR_RETURN_COPY,
  calendarAppLinks,
  discordLinkedMessage,
  discordUnlinkedMessage,
  useActiveChapterId,
  useBeginDiscordAuthorLink,
  useCalendarFeedLink,
  useDisconnectGoogleCalendar,
  useDiscordAuthorLink,
  useGoogleCalendarStatus,
  useResetCalendarFeedLink,
  useStartGoogleCalendarConnect,
  useUnlinkDiscordAuthor,
  failureLine,
} from "@repo/hooks";
import { NothingToCopy } from "@repo/hooks/use-copy-state";
import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import {
  useDiscordLinkReturn,
  useGoogleCalendarReturn,
  useRefreshDiscordThreads,
} from "@/lib/linked-apps/returns";
import { errorToast, toast } from "@repo/ui/web/toast";
import { useCopying } from "@repo/ui/web/copy";

/**
 * What Settings › Linked apps does in the new Frapp (3F3, #7445), apart from
 * how it draws: connecting and disconnecting Google Calendar, the calendar
 * link, and linking Discord. The same requests as today's rows
 * (`components/linked-apps/*`, `lib/events/*`), said in the new tree's
 * toasts, with their words from `@repo/hooks` (`settings-user-pages.ts`).
 *
 * Both sign-ins come back to `/preferences?section=apps`, which is sent to
 * this page with its query (`PREFERENCES_RETURNS` in `frapp/flip-map.js`), and
 * finish on arrival through the returns both trees share
 * (`lib/linked-apps/returns.ts`).
 */

/** Google Calendar's row: connect, disconnect, and the sign-in's return. */
export function useGoogleCalendarRow() {
  const status = useGoogleCalendarStatus();
  const start = useStartGoogleCalendarConnect();
  const disconnectMutation = useDisconnectGoogleCalendar();
  useGoogleCalendarReturn({
    // Saying no at Google is the member's own choice, not a failure.
    returned: (kind) =>
      (kind === "denied" ? toast : errorToast)({
        line: GOOGLE_CALENDAR_RETURN_COPY[kind],
      }),
    connected: () =>
      toast({
        line: `${GOOGLE_CALENDAR_CONNECT_COPY.connectedTitle}. ${GOOGLE_CALENDAR_CONNECT_COPY.connectedLine}`,
      }),
    confirmFailed: (error) =>
      errorToast({
        line: failureLine(error, GOOGLE_CALENDAR_RETURN_COPY.failed, {
          serverWritesForMembers: true,
        }),
      }),
  });

  async function connect() {
    try {
      const url = await start.mutateAsync({
        client: "web",
        webReturn: "linked_apps",
      });
      window.location.assign(url);
    } catch (error) {
      errorToast({
        line: failureLine(error, GOOGLE_CALENDAR_CONNECT_COPY.openFailed),
      });
    }
  }

  /** Called once the member has said yes to the dialog. */
  async function disconnect() {
    try {
      await disconnectMutation.mutateAsync();
      toast({ line: GOOGLE_CALENDAR_CONNECT_COPY.disconnected });
    } catch (error) {
      errorToast({
        line: failureLine(error, GOOGLE_CALENDAR_CONNECT_COPY.disconnectFailed),
      });
    }
  }

  return {
    status,
    connect,
    disconnect,
    connecting: start.isPending,
    disconnecting: disconnectMutation.isPending,
  };
}

/** The link just asked for, or the toast that says it couldn't be had. */
function madeUrl(url: string | undefined): string {
  if (url) return url;
  errorToast({ line: CALENDAR_LINK_COPY.loadFailed });
  throw new NothingToCopy();
}

/**
 * Calendar apps: the member's private subscription link. Made the first
 * time it is asked for (Copy, or the ⋯), never when the page opens.
 */
export function useCalendarLinkRow() {
  const [wanted, setWanted] = useState(false);
  const link = useCalendarFeedLink({ enabled: wanted });
  const resetMutation = useResetCalendarFeedLink();
  const apps = link.data ? calendarAppLinks(link.data) : null;

  const copying = useCopying();
  const copy = () => {
    setWanted(true);
    const known = link.data?.url;
    void copying.copy(
      "link",
      () => known ?? link.refetch().then(({ data }) => madeUrl(data?.url)),
      "Copy calendar link",
    );
  };

  /** Called once the member has said yes to the dialog. */
  async function reset() {
    try {
      await resetMutation.mutateAsync();
      toast({ line: CALENDAR_LINK_COPY.resetDone });
    } catch (error) {
      errorToast({
        line: failureLine(error, CALENDAR_LINK_COPY.resetFailed),
        track: "linked-apps-actions: reset failed",
      });
    }
  }

  return {
    link,
    apps,
    want: () => setWanted(true),
    copy,
    copyShown: copying.shownFor("link"),
    reset,
    resetting: resetMutation.isPending,
  };
}

/**
 * Discord's row (#2878): a member links their own Discord account so the
 * chapter's imported history they wrote is theirs. Linking and unlinking
 * change who a message's sender is, and imported messages never arrive
 * over Realtime, so open threads holding them are read again (#4543).
 */
export function useDiscordRow() {
  const chapterId = useActiveChapterId();
  const link = useDiscordAuthorLink();
  const begin = useBeginDiscordAuthorLink();
  const unlinkMutation = useUnlinkDiscordAuthor();
  const refreshThreads = useRefreshDiscordThreads();
  const { confirming } = useDiscordLinkReturn(link.data, {
    returned: (kind) =>
      (kind === "declined" ? toast : errorToast)({
        line: DISCORD_LINK_RETURN_COPY[kind],
      }),
    linked: (count) =>
      toast({
        line: discordLinkedMessage(count),
        track: "linked-apps-actions: discord linked message",
      }),
    confirmFailed: (error) =>
      errorToast({
        line: failureLine(
          error,
          DISCORD_LINK_FAILURE_COPY.confirm,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      }),
  });

  async function start() {
    try {
      const result = await begin.mutateAsync({ client: "web" });
      if (!result?.authorize_url) {
        throw new Error("The API did not return a Discord link.");
      }
      // A full navigation: Discord's sign-in refuses a frame, and a popup is
      // what browsers block.
      window.location.assign(result.authorize_url);
    } catch (error) {
      errorToast({
        line: failureLine(
          error,
          DISCORD_LINK_FAILURE_COPY.start,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      });
    }
  }

  async function unlink() {
    // Read before the unlink: its answer doesn't name the account.
    const discordUserId = link.data?.discord_user_id ?? null;
    try {
      const result = await unlinkMutation.mutateAsync();
      refreshThreads(discordUserId === null ? null : [discordUserId]);
      toast({
        line: discordUnlinkedMessage(result?.messages_restored ?? 0),
        track: "linked-apps-actions: discord unlinked message",
      });
    } catch (error) {
      errorToast({
        line: failureLine(
          error,
          DISCORD_LINK_FAILURE_COPY.unlink,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      });
    }
  }

  return {
    chapterId,
    link,
    start,
    unlink,
    confirming,
    busy: confirming || begin.isPending || unlinkMutation.isPending,
  };
}
