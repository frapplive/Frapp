"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import { endAccessHold, startAccessHold } from "./access-hold";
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

/**
 * Drawing the app from its saved copy while the gate's reads are out, for
 * both apps' gates (#8691). True while the app should be drawn that way:
 * this device opened it here before (`mayDraw`), and the gate hasn't answered
 * once yet. From the first answer on, the gate's own verdict draws.
 *
 * Requests are held for as long (`access-hold.ts`), from before the app is
 * drawn, so the first thing a screen asks already waits.
 */
export function useKeptGate({
  verdict,
  mayDraw,
  lost,
  forget,
}: {
  verdict: AppGateVerdict;
  mayDraw: boolean;
  /** `lostTheChapter`'s answer. */
  lost: boolean;
  /** Deletes the saved copy from this device. */
  forget: () => void;
}): boolean {
  const [drawing, setDrawing] = useState(false);
  const answered = useRef(false);
  useEffect(() => {
    if (verdict !== "hold") {
      answered.current = true;
      endAccessHold(verdict === "open" || verdict === "elsewhere");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the hold on requests must start before the app is drawn and end with it
      setDrawing(false);
    } else if (mayDraw && !answered.current) {
      startAccessHold();
      setDrawing(true);
    }
  }, [verdict, mayDraw]);
  // Leaving the gate's pages: nothing is left waiting.
  useEffect(() => () => endAccessHold(true), []);

  const forgetRef = useRef(forget);
  useEffect(() => {
    forgetRef.current = forget;
  });
  useEffect(() => {
    if (lost) forgetRef.current();
  }, [lost]);

  return drawing && verdict === "hold" && !lost;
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
