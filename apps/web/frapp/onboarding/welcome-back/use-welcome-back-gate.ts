"use client";

import { useEffect } from "react";
import { useSignedInDevices } from "@repo/hooks/signed-in-devices";
import { useViewerUserId } from "@repo/hooks/use-user";
import {
  welcomeBackDecision,
  type WelcomeBackGate,
} from "@repo/hooks/welcome-back";
import { rememberHeldAccount, useWelcomeBackMemory } from "./welcome-back-memory";

/**
 * The gate's Welcome back question on the web (Cutover 4.6, #6564): an
 * account this browser has never held, on a sign-in made today
 * (`welcomeBackDecision`). The devices list is read only while that is still
 * the question, so once per account per browser; an answer that settles it
 * for good is written to the browser's memory at once. The phone's twin is
 * `apps/mobile/frapp/onboarding/welcome-back/use-welcome-back-gate.ts`.
 */
export function useWelcomeBackGate(
  chapterCreatedAt: string | null | undefined,
): WelcomeBackGate {
  const userId = useViewerUserId();
  const { held } = useWelcomeBackMemory();
  const asking = held !== undefined && !!userId && !held.includes(userId);
  const devices = useSignedInDevices({ enabled: asking });
  const decision = welcomeBackDecision({
    held,
    userId,
    devices: devices.data,
    devicesFailed: devices.isError,
    chapterCreatedAt,
  });
  useEffect(() => {
    if (decision.remember && userId) rememberHeldAccount(userId);
  }, [decision.remember, userId]);
  return decision.gate;
}
