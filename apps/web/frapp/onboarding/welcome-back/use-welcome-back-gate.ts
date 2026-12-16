"use client";

import { useWelcomeBackDecision } from "@repo/hooks/welcome-back-gate";
import {
  rememberHeldAccount,
  useWelcomeBackMemory,
} from "./welcome-back-memory";

/** The gate's Welcome back question (#6564), against this browser's memory. */
export const useWelcomeBackGate = (chapterCreatedAt?: string | null) =>
  useWelcomeBackDecision({
    held: useWelcomeBackMemory().held,
    chapterCreatedAt,
    remember: rememberHeldAccount,
  });
