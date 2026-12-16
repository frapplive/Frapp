import { useWelcomeBackDecision } from "@repo/hooks/welcome-back-gate";
import {
  rememberHeldAccount,
  useWelcomeBackMemory,
} from "./welcome-back-memory";

/**
 * The gate's Welcome back question (#6564), against this phone's memory;
 * `useWelcomeBackDecision` keeps it from ever blocking entry, offline too.
 */
export function useWelcomeBackGate(chapterCreatedAt?: string | null) {
  const { held } = useWelcomeBackMemory();
  return useWelcomeBackDecision({
    held,
    chapterCreatedAt,
    remember: rememberHeldAccount,
  });
}
