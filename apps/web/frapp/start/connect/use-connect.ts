"use client";

import { useEffect, useRef, useState } from "react";
import {
  connectRequestIsOver,
  useAnswerConnect,
  useConnectRequest,
  useReleaseConnect,
} from "@repo/hooks/ai-connections";
import { errorCopy } from "@repo/hooks/error-copy";
import { useActiveChapterId } from "@repo/hooks";
import { useListChapters } from "@repo/hooks/use-chapters";
import { yourChapter, yourHouse } from "@repo/hooks/use-your-chapters";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { FRAPP_HOUSE, type HouseView } from "@repo/house-scene/view";
import { timing } from "@repo/theme/tokens";
import {
  AI_APPS,
  ERROR_CARD_WORDS,
  START_WORDS,
  toastLine,
} from "@repo/validation";
import { actionFailure, type ActionFailure } from "@repo/ui/web/failure-toast";
import { signOutCurrentSession } from "@/lib/auth/session";
import { signInPath } from "@/lib/auth/redirect";
import type { Away } from "../away";
import { useStartSession } from "../use-start-session";
import { connectedHere } from "./connected-here";

/** The lights over the door. */
const LIGHTS = 6;
/** By this one the words have faded, and on a phone the house has their room. */
const WORDS_GONE = 2;

/**
 * Connecting an AI app (#8039), a yes or a no: what is asked, which chapter it
 * is for, and the way back to the app. On a yes the lights over the chapter's
 * door come up one by one while it is being connected. The house moves during
 * that wait and never adds to it. Then the page says that it worked. The app
 * needs this browser back to finish, so only a page still up a while later says
 * that the tab can be closed.
 *
 * `here` is this page's own address, which another account comes back to.
 */
export function useConnect(requestId: string | null, here: string) {
  const session = useStartSession();
  const signedIn = session.state === "signed-in";
  const [switching, setSwitching] = useState(false);
  const request = useConnectRequest(requestId, {
    // Read again while it is let go of, it would be this account's once more.
    enabled: signedIn && !switching,
  });
  const list = useListChapters({ enabled: signedIn });
  const answer = useAnswerConnect(requestId);
  const release = useReleaseConnect(requestId);
  const activeId = useActiveChapterId();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [away, setAway] = useState<Away>("no");
  const [connecting, setConnecting] = useState(false);
  const [told, setTold] = useState<"yes" | "no" | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { track: string; again: () => void }) | null
  >(null);
  const answering = useRef(false);
  const lights = useLights(connecting);
  useFreshOnReturn();

  const status = request.data?.status;
  // The chapters it may be connected to. Refused, the page is still at theirs.
  const mayPick = status === "ask" ? request.data?.chapter_ids : null;
  const rows = Array.isArray(list.data)
    ? list.data.filter(
        ({ kind, chapter_id }) =>
          kind !== "council" && (!mayPick || mayPick.includes(chapter_id)),
      )
    : null;
  const over =
    requestId === null ||
    connectRequestIsOver(request.error) ||
    connectRequestIsOver(answer.error) ||
    connectRequestIsOver(release.error);
  const kept = connectedHere.read(requestId);
  const row =
    rows?.find(({ chapter_id }) => chapter_id === kept?.chapterId) ??
    rows?.find(({ chapter_id }) => chapter_id === pickedId) ??
    rows?.find(({ chapter_id }) => chapter_id === activeId) ??
    rows?.[0] ??
    null;
  const termsDue = request.data?.terms_due ?? false;
  // Back to this page, or a reload of it, once it was connected.
  const cameBack = over && kept !== null;
  const finished = told === "yes" || status === "answered" || cameBack;
  const asking = request.data?.app ?? kept?.app ?? null;
  const app = asking ? AI_APPS[asking] : null;
  const tabStays = useTabStays(finished || told === "no") || cameBack;

  // It was connected before this page opened: straight back to the app.
  const goesTo = request.data?.redirect_url ?? null;
  useEffect(() => {
    if (!goesTo) return;
    if (asking && !connectedHere.read(requestId)) {
      connectedHere.write(requestId, { app: asking, chapterId: null });
    }
    window.location.replace(goesTo);
  }, [goesTo, asking, requestId]);

  async function say(reply: Parameters<typeof answer.mutateAsync>[0]) {
    if (answering.current) return;
    answering.current = true;
    setFailure(null);
    setAway("leaving");
    setConnecting(reply !== "no");
    try {
      const url = await answer.mutateAsync(reply);
      if (reply !== "no") {
        if (asking) {
          const { chapterId } = reply;
          connectedHere.write(requestId, { app: asking, chapterId });
        }
        setAway("no");
        setConnecting(false);
      }
      setTold(reply === "no" ? "no" : "yes");
      window.location.assign(url);
    } catch (error) {
      answering.current = false;
      setAway("no");
      setConnecting(false);
      if (connectRequestIsOver(error)) return;
      setFailure({
        ...actionFailure(
          error,
          toastLine(
            (reply === "no"
              ? START_WORDS.goBackFailed
              : START_WORDS.connectFailed)(app?.name ?? ""),
            errorCopy(error),
          ),
        ),
        track: "connect-app: answer failed",
        again: () => void say(reply),
      });
    }
  }

  /** Out of this account, and back here in the one they sign in to next. */
  async function switchAccount() {
    if (answering.current) return;
    answering.current = true;
    setFailure(null);
    setSwitching(true);
    setAway("leaving");
    try {
      await release.mutateAsync();
      // This browser only: their phone stays signed in.
      await signOutCurrentSession();
      // A full load, so nothing of this account stays in memory.
      window.location.assign(signInPath(here));
    } catch (error) {
      answering.current = false;
      setSwitching(false);
      setAway("no");
      if (connectRequestIsOver(error)) return;
      setFailure({
        ...actionFailure(
          error,
          toastLine(START_WORDS.switchFailed, errorCopy(error)),
        ),
        track: "connect-app: switch failed",
        again: () => void switchAccount(),
      });
    }
  }

  const unread =
    session.state === "failed"
      ? { line: null, retrying: session.asking, retry: session.recheck }
      : !over && request.isError
        ? {
            line: errorCopy(request.error),
            retrying: request.isFetching,
            retry: () => void request.refetch(),
          }
        : list.isError && !rows
          ? {
              line: errorCopy(list.error),
              retrying: list.isFetching,
              retry: () => void list.refetch(),
            }
          : null;

  const step = finished
    ? "done"
    : told === "no" && tabStays
      ? "declined"
      : unread
        ? "unread"
        : over
          ? "over"
          : !status || !rows
            ? "opening"
            : status === "unknown_app" || !app
              ? "unknown"
              : status === "not_allowed" || !row
                ? "refused"
                : "ask";

  const own = row ? yourHouse(row) : FRAPP_HOUSE;
  const views: Record<typeof step, HouseView | null> = {
    opening: null,
    ask: connecting ? { ...own, place: "porch", digits: lights } : own,
    // Its flag goes up with the chapter's name, not after Frapp's.
    done: rows ? { ...own, place: "porch", digits: LIGHTS } : null,
    declined: own,
    refused: { ...own, lit: false },
    unread: { ...FRAPP_HOUSE, lit: false },
    over: { ...FRAPP_HOUSE, lit: false },
    unknown: { ...FRAPP_HOUSE, lit: false },
  };

  return {
    // Switching goes to sign-in by itself.
    signedOut: session.state === "signed-out" && !switching,
    step,
    house: views[step],
    away: step === "declined" ? "no" : away,
    connecting,
    /** The browser had its chance to leave for the app, and didn't. */
    tabStays,
    termsDue,
    email: session.email,
    /** The words are off the page, and what they stood on is the house's. */
    wordsGone: connecting && lights >= WORDS_GONE,
    app,
    chapter: row ? yourChapter(row) : null,
    /** What that chapter calls its Recruitment page. */
    recruitment: vocab("recruitment", memberViewVocabulary(row?.chapter)),
    chapters: rows?.map(yourChapter) ?? [],
    pick: (id: string) => {
      setPickedId(id);
      // Its Try again was for the chapter before this one.
      setFailure(null);
    },
    connect: () => {
      if (row) void say({ chapterId: row.chapter_id, agrees: termsDue });
    },
    decline: () => void say("no"),
    switchAccount: () => void switchAccount(),
    failure,
    unread: unread && { title: ERROR_CARD_WORDS.title, ...unread },
  } as const;
}

export type Connect = ReturnType<typeof useConnect>;

/** How many lights are up: one more each beat while it is being connected. */
function useLights(on: boolean): number {
  const [lights, setLights] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(
      () => setLights((count) => Math.min(count + 1, LIGHTS)),
      timing.doorLightBeat,
    );
    return () => {
      clearInterval(timer);
      setLights(0);
    };
  }, [on]);
  return lights;
}

/** Whether the page is still up a while after the browser was sent to the app. */
function useTabStays(sent: boolean): boolean {
  const [stays, setStays] = useState(false);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setStays(true), timing.tabStays);
    return () => clearTimeout(timer);
  }, [sent]);
  return stays;
}

/** The browser's Back can bring the page up as it was left, its question gone. */
function useFreshOnReturn() {
  useEffect(() => {
    const cameBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) window.location.reload();
    };
    window.addEventListener("pageshow", cameBack);
    return () => window.removeEventListener("pageshow", cameBack);
  }, []);
}
