"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import { APP_GATE_WORDS } from "@repo/validation";
import { canTryAgain } from "./error-copy";
import {
  accessHold,
  endAccessHold,
  startAccessCheck,
  startAccessHold,
} from "./access-hold";
import type { AppGateMembership, AppGateVerdict } from "./app-gate";

/**
 * Whether the check says this member has lost the chapter the saved copy is
 * of: in no chapter, not in this one, or refused by it. Their copy is deleted
 * then, not only hidden (Paul, 2026-12-22).
 */
export function lostTheChapter({
  verdict,
  memberships,
  activeChapterId,
  permissionsError,
}: {
  verdict: AppGateVerdict;
  memberships: readonly AppGateMembership[] | undefined;
  activeChapterId: string | null;
  permissionsError: unknown;
}): boolean {
  if (verdict === "no-chapter" || verdict === "no-access") return true;
  if (!activeChapterId) return false;
  return (
    statusOf(permissionsError) === 403 ||
    (memberships !== undefined &&
      !memberships.some((row) => row.chapter_id === activeChapterId))
  );
}

/** How long after a check that failed the gate asks again by itself. */
export const GATE_RETRY_MS = 15_000;

/** The gate's two hands on what a device keeps, from each app's `useKeptCopy`. */
export interface KeptCopy {
  /** Records whether the next visit may draw from the copy. */
  keepOpen: (open: boolean) => void;
  /** Deletes the copy from this device. */
  forget: () => void;
}

/** The app's own toast, which says a failed check without covering the page. */
export interface GateToasts {
  errorToast: (message: {
    line: string;
    retry: () => void;
    lasting: boolean;
  }) => number;
  dismissToast: (id: number) => unknown;
}

/** The verdicts that say nothing about whether the next visit may draw. */
const UNSETTLED: ReadonlySet<AppGateVerdict> = new Set([
  "hold",
  "failed",
  "elsewhere",
]);

/** What a gate draws while it has no answer. */
export interface Waiting {
  /** The app, from its saved copy. */
  drawn: boolean;
  /**
   * The check that failed, with nothing drawn to toast over. It stays while
   * the check is asked again, so its card doesn't come and go with each try.
   */
  failure: { error: unknown } | null;
}

/**
 * Drawing the app from its saved copy while the gate's reads are out, for
 * both apps' gates (#8691). `drawn` while the app should be drawn that way:
 * this device opened it here before (`mayDraw`), and the gate hasn't answered
 * once yet. From the first answer on, the gate's own verdict draws.
 *
 * A check that fails (a server error, a timeout) isn't an answer: what is on
 * screen stays, still held, and an error toast says so with Try again. With
 * nothing drawn the gate says it itself (`failure`). Either way the gate also
 * asks again by itself every `GATE_RETRY_MS`, where asking again can help: on
 * a bad network nothing else would, because the device never went offline. A
 * failure never starts a drawing.
 *
 * Requests are held for as long (`access-hold.ts`), from before the app is
 * drawn, so the first thing a screen asks already waits. When the drawing
 * stops for any reason but the check passing, a move to another chapter
 * included, what waited is refused: it was asked for the space that was on
 * screen. A check that is out with nothing drawn is said too
 * (`startAccessCheck`), for the reads that are sent ahead of it.
 */
export function useKeptGate({
  verdict,
  mayDraw,
  previewingRole,
  lost,
  copy,
  error,
  retry,
  toasts,
}: {
  verdict: AppGateVerdict;
  /** This device kept a copy that opened, and it serves the page asked for. */
  mayDraw: boolean;
  /** An officer viewing as a role neither draws the copy nor writes to it. */
  previewingRole: boolean;
  /** `lostTheChapter`'s answer. */
  lost: boolean;
  copy: KeptCopy;
  /** What the first failed read failed with. */
  error: unknown;
  /** Asks the gate's failed reads again. */
  retry: () => void;
  toasts: GateToasts;
}): Waiting {
  const out = verdict === "hold" || verdict === "failed";
  const may = mayDraw && !previewingRole && !lost;
  const [drawing, setDrawing] = useState(false);
  const answered = useRef(false);
  useEffect(() => {
    if (!out) {
      answered.current = true;
      endAccessHold(verdict === "open" || verdict === "elsewhere");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the hold on requests must start before the app is drawn and end with it
      setDrawing(false);
      return;
    }
    if (!may) {
      if (accessHold()) endAccessHold(false);
      setDrawing(false);
    } else if (verdict === "hold" && !answered.current) {
      startAccessHold();
      setDrawing(true);
    }
    startAccessCheck();
  }, [verdict, out, may]);
  // Leaving the gate's pages: nothing is left waiting.
  useEffect(() => () => endAccessHold(true), []);

  const hands = useRef({ copy, retry, toasts });
  useEffect(() => {
    hands.current = { copy, retry, toasts };
  });
  useEffect(() => {
    if (lost) hands.current.copy.forget();
  }, [lost]);
  // Whether the next visit may draw: the answer this one got. A check that
  // failed or is still out leaves the last one.
  useEffect(() => {
    if (!UNSETTLED.has(verdict) && !previewingRole)
      copy.keepOpen(verdict === "open");
  }, [verdict, previewingRole, copy]);

  const drawn = drawing && out && may;
  const failed = verdict === "failed";
  const toasting = drawn && failed;
  useEffect(() => {
    if (!toasting) return;
    const { errorToast, dismissToast } = hands.current.toasts;
    const said = errorToast({
      line: APP_GATE_WORDS.failedTitle,
      retry: () => hands.current.retry(),
      lasting: true,
    });
    return () => void dismissToast(said);
  }, [toasting]);
  const asking = failed && (drawn || canTryAgain(error));
  useEffect(() => {
    if (!asking) return;
    const timer = setInterval(() => hands.current.retry(), GATE_RETRY_MS);
    return () => clearInterval(timer);
  }, [asking]);

  const [failure, setFailure] = useState<Waiting["failure"]>(null);
  if (failed) {
    if (!failure || failure.error !== error) setFailure({ error });
  } else if (failure && !out) setFailure(null);

  return { drawn, failure: drawn ? null : failure };
}

const GateOpenContext = createContext(true);

/** Says whether the gate has opened to what it draws. */
export const GateOpenProvider = GateOpenContext.Provider;

/**
 * False while the app is drawn from its saved copy and the access check is
 * still out. What acts once by itself (What's new, a notice, keeping how the
 * shell looks) waits for true.
 */
export function useGateOpen(): boolean {
  return useContext(GateOpenContext);
}
