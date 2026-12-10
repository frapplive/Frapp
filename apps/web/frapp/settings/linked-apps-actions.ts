"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CALENDAR_LINK_COPY,
  DISCORD_LINK_FAILURE_COPY,
  DISCORD_LINK_RETURN_COPY,
  GOOGLE_CALENDAR_CONNECT_COPY,
  GOOGLE_CALENDAR_RETURN_COPY,
  GOOGLE_CALENDAR_RETURN_PARAMS,
  calendarAppLinks,
  discordLinkedMessage,
  discordUnlinkedMessage,
  errorCopy,
  readDiscordLinkReturn,
  readGoogleCalendarReturn,
  useActiveChapterId,
  useBeginDiscordAuthorLink,
  useCalendarFeedLink,
  useConfirmDiscordAuthorLink,
  useConfirmGoogleCalendarConnect,
  useDisconnectGoogleCalendar,
  useDiscordAuthorLink,
  useGoogleCalendarStatus,
  useResetCalendarFeedLink,
  useStartGoogleCalendarConnect,
  useUnlinkDiscordAuthor,
} from "@repo/hooks";
import {
  discordAuthorsMovedByLink,
  refreshTimelinesForDiscordAuthor,
} from "@repo/chat-core/discord-author-reads";
import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { toast } from "../ui/toast";

/**
 * What Settings › Linked apps does in the new Frapp (3F3, #7445), apart from
 * how it draws: connecting and finishing Google Calendar, the calendar link,
 * and linking Discord. The same requests, in the same order, as today's
 * rows (`components/linked-apps/*`, `lib/events/*`), said in the new tree's
 * toasts and asked in its dialogs, with their words from `@repo/hooks`
 * (`settings-user-pages.ts`), so the two trees say one thing.
 *
 * Both sign-ins come back to `/preferences?section=apps`, which the preview
 * serves from this page (`frapp/preview.js`, `PREFERENCES_ROUTES`), and
 * finish on arrival.
 */

/**
 * Strips a return's one-time values from the address bar at once: a code
 * or a handshake is a credential, and a URL is the most-copied place a
 * value can sit.
 */
function stripParams(url: URL, params: readonly string[]) {
  for (const param of params) url.searchParams.delete(param);
  window.history.replaceState(null, "", url.toString());
}

/** Google Calendar's row: connect, disconnect, and the sign-in's return. */
export function useGoogleCalendarRow() {
  const status = useGoogleCalendarStatus();
  const start = useStartGoogleCalendarConnect();
  const disconnectMutation = useDisconnectGoogleCalendar();
  const chapterId = useActiveChapterId();
  const confirmConnect = useConfirmGoogleCalendarConnect().mutateAsync;
  const pending = useRef<{ code: string; state: string } | null>(null);
  const handled = useRef(false);

  // Read once, on mount. A ref, so React's development double-invoke can't
  // spend the code twice.
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const url = new URL(window.location.href);
    const outcome = readGoogleCalendarReturn(url.searchParams);
    if (!outcome) return;
    if (outcome.kind === "confirm") {
      pending.current = { code: outcome.code, state: outcome.state };
    } else {
      toast({ line: GOOGLE_CALENDAR_RETURN_COPY[outcome.kind] });
    }
    stripParams(url, GOOGLE_CALENDAR_RETURN_PARAMS);
  }, []);

  // Finished once a chapter is active, exactly once.
  useEffect(() => {
    const finish = pending.current;
    if (!finish || !chapterId) return;
    pending.current = null;
    confirmConnect(finish)
      .then(() =>
        toast({
          line: `${GOOGLE_CALENDAR_CONNECT_COPY.connectedTitle}. ${GOOGLE_CALENDAR_CONNECT_COPY.connectedLine}`,
        }),
      )
      .catch((error: unknown) =>
        toast({
          line: errorCopy(error, GOOGLE_CALENDAR_RETURN_COPY.failed, {
            serverWritesForMembers: true,
          }),
        }),
      );
  }, [chapterId, confirmConnect]);

  async function connect() {
    try {
      const url = await start.mutateAsync({
        client: "web",
        webReturn: "linked_apps",
      });
      window.location.assign(url);
    } catch (error) {
      toast({
        line: errorCopy(error, GOOGLE_CALENDAR_CONNECT_COPY.openFailed),
      });
    }
  }

  /** Called once the member has said yes to the dialog. */
  async function disconnect() {
    try {
      await disconnectMutation.mutateAsync();
      toast({ line: GOOGLE_CALENDAR_CONNECT_COPY.disconnected });
    } catch (error) {
      toast({
        line: errorCopy(error, GOOGLE_CALENDAR_CONNECT_COPY.disconnectFailed),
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

/**
 * Calendar apps: the member's private subscription link. Made the first
 * time it is asked for (Copy, or the ⋯), never when the page opens.
 */
export function useCalendarLinkRow() {
  const [wanted, setWanted] = useState(false);
  const link = useCalendarFeedLink({ enabled: wanted });
  const resetMutation = useResetCalendarFeedLink();
  const apps = link.data ? calendarAppLinks(link.data) : null;

  async function copy() {
    setWanted(true);
    const url = link.data?.url ?? (await link.refetch()).data?.url;
    if (!url) return;
    try {
      // Inside the try: without a secure context `navigator.clipboard` is
      // undefined and the call throws before any promise exists.
      await navigator.clipboard.writeText(url);
      toast({ line: CALENDAR_LINK_COPY.copied });
    } catch {
      toast({
        line: `${CALENDAR_LINK_COPY.copyFailedTitle}. ${CALENDAR_LINK_COPY.copyFailedLine}`,
      });
    }
  }

  /** Called once the member has said yes to the dialog. */
  async function reset() {
    try {
      await resetMutation.mutateAsync();
      toast({ line: CALENDAR_LINK_COPY.resetDone });
    } catch {
      toast({ line: CALENDAR_LINK_COPY.resetFailed });
    }
  }

  return {
    link,
    apps,
    want: () => setWanted(true),
    copy,
    reset,
    resetting: resetMutation.isPending,
  };
}

/** The Discord return's two values (`?discord=pending&handshake=<token>`). */
const DISCORD_RETURN_PARAMS = ["discord", "handshake"] as const;

/**
 * Discord's row (#2878): a member links their own Discord account so the
 * chapter's imported history they wrote is theirs. The round trip comes
 * back with a one-time handshake that only the member who started it can
 * spend (the API checks), spent here on arrival, once. Linking and
 * unlinking change who a message's sender is, and imported messages never
 * arrive over Realtime, so open threads holding them are read again
 * (`refreshTimelinesForDiscordAuthor`, #4543).
 */
export function useDiscordRow() {
  const chapterId = useActiveChapterId();
  const link = useDiscordAuthorLink();
  const begin = useBeginDiscordAuthorLink();
  const confirm = useConfirmDiscordAuthorLink();
  const unlinkMutation = useUnlinkDiscordAuthor();
  const queryClient = useQueryClient();

  const handshake = useRef<string | null>(null);
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("discord")) return;
    const outcome = readDiscordLinkReturn(url.searchParams);
    if (outcome?.kind === "confirm") {
      handshake.current = outcome.handshake;
    } else if (outcome) {
      toast({ line: DISCORD_LINK_RETURN_COPY[outcome.kind] });
    }
    stripParams(url, DISCORD_RETURN_PARAMS);
  }, []);

  const refreshThreads = useCallback(
    (discordUserIds: string[] | null) => {
      void refreshTimelinesForDiscordAuthor(queryClient, discordUserIds);
    },
    [queryClient],
  );
  // The link as of now, for the confirm: a link to a different account
  // replaces the one held, and that account's rows go back too.
  const linkedRef = useRef(link.data);
  useEffect(() => {
    linkedRef.current = link.data;
  }, [link.data]);

  const confirmLink = confirm.mutateAsync;
  useEffect(() => {
    const token = handshake.current;
    if (!token || !chapterId) return;
    handshake.current = null;
    confirmLink({ handshake: token })
      .then((result) => {
        refreshThreads(
          discordAuthorsMovedByLink(
            result?.discord_user_id ?? null,
            linkedRef.current,
          ),
        );
        toast({ line: discordLinkedMessage(result?.messages_linked ?? 0) });
      })
      .catch((error: unknown) =>
        toast({
          line: errorCopy(
            error,
            DISCORD_LINK_FAILURE_COPY.confirm,
            DISCORD_ROUTES_WRITE_FOR_MEMBERS,
          ),
        }),
      );
  }, [chapterId, confirmLink, refreshThreads]);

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
      toast({
        line: errorCopy(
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
      toast({ line: discordUnlinkedMessage(result?.messages_restored ?? 0) });
    } catch (error) {
      toast({
        line: errorCopy(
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
    confirming: confirm.isPending,
    busy: confirm.isPending || begin.isPending || unlinkMutation.isPending,
  };
}
