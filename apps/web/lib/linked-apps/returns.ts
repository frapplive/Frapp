"use client";

import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  GOOGLE_CALENDAR_RETURN_PARAMS,
  readDiscordLinkReturn,
  readGoogleCalendarReturn,
  signInMethodLabel,
  useActiveChapterId,
  useConfirmDiscordAuthorLink,
  useConfirmGoogleCalendarConnect,
  type DiscordLinkReturn,
  type GoogleCalendarReturn,
} from "@repo/hooks";
import {
  discordAuthorsMovedByLink,
  refreshTimelinesForDiscordAuthor,
} from "@repo/chat-core/discord-author-reads";
import { LINKING_PARAM } from "@/lib/auth/link-identity";
import { LINK_ERROR_PARAM } from "@/lib/auth/redirect";

/**
 * The three outside sign-ins that come back to a web page with a one-time
 * value in its address (#5407, #2878, #2223): Google Calendar's code,
 * Discord's handshake, and Link a sign-in method's outcome. One reading of
 * each for both trees: today's rows (`lib/events/google-calendar-connect.tsx`,
 * `components/linked-apps/discord-row.tsx`, `sign-in-methods.tsx`) and the new
 * Settings' Linked apps and Account (3F3, #7445) call these and say the
 * outcome in their own toasts. While the preview runs, the same return lands
 * on either tree, so a change to what is stripped or spent once is made here
 * once.
 *
 * Each is read once, on mount, and stripped from the address bar at once: a
 * code or a handshake is a credential, and a URL is the most-copied place a
 * value can sit. A confirm runs once a chapter is active, exactly once; the
 * ref is cleared first, so React's development double-invoke can't spend it
 * twice and report a failure over a link that worked.
 */

function stripParams(url: URL, params: readonly string[]) {
  for (const param of params) url.searchParams.delete(param);
  window.history.replaceState(null, "", url.toString());
}

/** The latest of a callback, so an effect that runs once reads the current one. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Google Calendar's return: finishes the sign-in, or says why it didn't. */
export function useGoogleCalendarReturn(say: {
  /** The sign-in came back without connecting. */
  returned: (kind: Exclude<GoogleCalendarReturn["kind"], "confirm">) => void;
  connected: () => void;
  confirmFailed: (error: unknown) => void;
}) {
  const chapterId = useActiveChapterId();
  const confirmConnect = useConfirmGoogleCalendarConnect().mutateAsync;
  const latest = useLatest(say);
  const pending = useRef<{ code: string; state: string } | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const url = new URL(window.location.href);
    const outcome = readGoogleCalendarReturn(url.searchParams);
    if (!outcome) return;
    if (outcome.kind === "confirm") {
      pending.current = { code: outcome.code, state: outcome.state };
    } else {
      latest.current.returned(outcome.kind);
    }
    stripParams(url, GOOGLE_CALENDAR_RETURN_PARAMS);
  }, [latest]);

  useEffect(() => {
    const finish = pending.current;
    if (!finish || !chapterId) return;
    pending.current = null;
    confirmConnect(finish).then(
      () => latest.current.connected(),
      (error: unknown) => latest.current.confirmFailed(error),
    );
  }, [chapterId, confirmConnect, latest]);
}

/** Discord's return (`?discord=<outcome>&handshake=<token>`). */
const DISCORD_RETURN_PARAMS = ["discord", "handshake"] as const;

type DiscordReturnKind = Exclude<DiscordLinkReturn["kind"], "confirm">;

/**
 * Discord's return: spends the handshake from the member's own session
 * (only the member who started it can, the API checks), then reads again
 * the open threads holding the moved accounts' imported messages, which
 * never arrive over Realtime (`refreshTimelinesForDiscordAuthor`, #4543).
 * `linked` is the link as the page last read it: a link to a different
 * account replaces it, and that account's rows go back too.
 */
export function useDiscordLinkReturn(
  linked: { discord_user_id?: string | null } | undefined,
  say: {
    returned: (kind: DiscordReturnKind) => void;
    linked: (messagesLinked: number) => void;
    confirmFailed: (error: unknown) => void;
  },
) {
  const chapterId = useActiveChapterId();
  const confirm = useConfirmDiscordAuthorLink();
  const queryClient = useQueryClient();
  const latest = useLatest(say);
  const linkedRef = useLatest(linked);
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
      latest.current.returned(outcome.kind);
    }
    stripParams(url, DISCORD_RETURN_PARAMS);
  }, [latest]);

  const confirmLink = confirm.mutateAsync;
  useEffect(() => {
    const token = handshake.current;
    if (!token || !chapterId) return;
    handshake.current = null;
    confirmLink({ handshake: token }).then(
      (result) => {
        void refreshTimelinesForDiscordAuthor(
          queryClient,
          discordAuthorsMovedByLink(
            result?.discord_user_id ?? null,
            linkedRef.current,
          ),
        );
        latest.current.linked(result?.messages_linked ?? 0);
      },
      (error: unknown) => latest.current.confirmFailed(error),
    );
  }, [chapterId, confirmLink, queryClient, latest, linkedRef]);

  /** The handshake is being spent: the row says "Linking…". */
  return { confirming: confirm.isPending };
}

/** Reads again the open threads holding one Discord account's imported messages. */
export function useRefreshDiscordThreads() {
  const queryClient = useQueryClient();
  return useCallback(
    (discordUserIds: string[] | null) =>
      void refreshTimelinesForDiscordAuthor(queryClient, discordUserIds),
    [queryClient],
  );
}

/**
 * Link a sign-in method's return (`?linking=<provider>`, and `linkError`
 * when it failed, which `/auth/callback` adds): read once, said, stripped.
 * `label` is the method's name, or "that account" for one this client
 * doesn't know.
 */
export function useSignInLinkReturn(
  say: (outcome: { label: string; failure: string | null }) => void,
) {
  const latest = useLatest(say);
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const url = new URL(window.location.href);
    const provider = url.searchParams.get(LINKING_PARAM);
    const failure = url.searchParams.get(LINK_ERROR_PARAM);
    if (!provider && !failure) return;
    const label =
      provider === "google" || provider === "apple"
        ? signInMethodLabel(provider)
        : "that account";
    latest.current({ label, failure });
    stripParams(url, [LINKING_PARAM, LINK_ERROR_PARAM]);
  }, [latest]);
}
