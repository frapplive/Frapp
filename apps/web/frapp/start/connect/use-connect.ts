"use client";

import { useEffect, useRef, useState } from "react";
import {
  connectRequestIsOver,
  useAnswerConnect,
  useConnectRequest,
} from "@repo/hooks/ai-connections";
import { errorCopy } from "@repo/hooks/error-copy";
import { useActiveChapterId } from "@repo/hooks";
import { useListChapters } from "@repo/hooks/use-chapters";
import { yourChapter, yourHouse } from "@repo/hooks/use-your-chapters";
import { FRAPP_HOUSE, type HouseView } from "@repo/house-scene/view";
import { timing } from "@repo/theme/tokens";
import {
  AI_APPS,
  ERROR_CARD_WORDS,
  START_WORDS,
  toastLine,
} from "@repo/validation";
import { actionFailure, type ActionFailure } from "@repo/ui/web/failure-toast";
import type { Away } from "../away";
import { useStartSession } from "../use-start-session";

/** The lights over the door. */
const LIGHTS = 6;
/** By this one the words have faded, and on a phone the house has their room. */
const WORDS_GONE = 2;

/**
 * Connecting an AI app (#8039), a yes or a no: what is asked, which chapter it
 * is for, and the way back to the app. On a yes the lights over the chapter's
 * door come up one by one while it is being connected, and the door opens as
 * the browser leaves. The house moves during that wait and never adds to it.
 */
export function useConnect(requestId: string | null) {
  const session = useStartSession();
  const signedIn = session.state === "signed-in";
  const request = useConnectRequest(requestId, { enabled: signedIn });
  const list = useListChapters({ enabled: signedIn });
  const answer = useAnswerConnect(requestId);
  const activeId = useActiveChapterId();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [away, setAway] = useState<Away>("no");
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState<
    (ActionFailure & { again: () => void }) | null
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
  const row =
    rows?.find(({ chapter_id }) => chapter_id === pickedId) ??
    rows?.find(({ chapter_id }) => chapter_id === activeId) ??
    rows?.[0] ??
    null;
  const app = request.data?.app ? AI_APPS[request.data.app] : null;
  const termsDue = request.data?.terms_due ?? false;
  const over =
    requestId === null ||
    connectRequestIsOver(request.error) ||
    connectRequestIsOver(answer.error);

  // It was connected before this page opened: straight back to the app.
  const goesTo = request.data?.redirect_url ?? null;
  useEffect(() => {
    if (goesTo) window.location.replace(goesTo);
  }, [goesTo]);

  async function say(reply: Parameters<typeof answer.mutateAsync>[0]) {
    if (answering.current) return;
    answering.current = true;
    setFailure(null);
    setAway("leaving");
    setConnecting(reply !== "no");
    try {
      const url = await answer.mutateAsync(reply);
      if (reply !== "no") setAway("through");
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
        again: () => void say(reply),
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

  const step = unread
    ? "unread"
    : over
      ? "over"
      : !status || !rows
        ? "opening"
        : status === "answered"
          ? "answered"
          : status === "unknown_app" || !app
            ? "unknown"
            : status === "not_allowed" || !row
              ? "refused"
              : "ask";

  const own = row ? yourHouse(row) : FRAPP_HOUSE;
  const house: HouseView | null =
    step === "opening"
      ? null
      : step === "ask" || step === "answered"
        ? connecting
          ? {
              ...own,
              place: "porch",
              digits: away === "through" ? LIGHTS : lights,
            }
          : own
        : { ...(step === "refused" ? own : FRAPP_HOUSE), lit: false };

  return {
    signedOut: session.state === "signed-out",
    step,
    house,
    away: step === "answered" ? ("leaving" as const) : away,
    connecting,
    termsDue,
    /** The words are off the page, and what they stood on is the house's. */
    wordsGone: connecting && lights >= WORDS_GONE,
    app,
    chapter: row ? yourChapter(row) : null,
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
