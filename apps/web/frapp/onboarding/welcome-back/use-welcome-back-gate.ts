"use client";

import { useWelcomeBackDecision } from "@repo/hooks/welcome-back-gate";
import type { WelcomeBackGate } from "@repo/hooks/welcome-back";
import { rememberHeldAccount, useWelcomeBackMemory } from "./welcome-back-memory";

/**
 * The gate's Welcome back question on the web (Cutover 4.6, #6564), read
 * against this browser's memory. The rule, the reads and the wait that keeps
 * it from ever blocking entry are `useWelcomeBackDecision`'s, which the
 * phone's twin (`apps/mobile/frapp/onboarding/welcome-back/use-welcome-back-gate.ts`)
 * reads too.
 */
export function useWelcomeBackGate(
  chapterCreatedAt: string | null | undefined,
): WelcomeBackGate {
  const { held } = useWelcomeBackMemory();
  return useWelcomeBackDecision({
    held,
    chapterCreatedAt,
    remember: rememberHeldAccount,
  });
}
