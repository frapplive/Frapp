"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiConsentState } from "./use-ai";

/**
 * The promise behind an AI entry point's consent gate (`spec/behavior/ai.md`
 * § Consent), for each app to draw Meet Frapp Intelligence over: web's
 * dialog, today's and the new tree's, and the phone's sheet, today's (its
 * `useAiConsentGate`) and the new tree's Ask page's. Grep for
 * `useAiConsentPrompt` for the current list before changing what it settles.
 *
 * `ensureConsent()` resolves `true` at once for a member who has Frapp
 * Intelligence on and `false` when the server has no AI. For anyone else it
 * sets `asking`, and resolves with what `answer` is later called with:
 * `true` on Continue, `false` on Not now or closing it. It rejects when the
 * standing can't be read (offline, a failed request), so the entry point can
 * say it couldn't check rather than doing nothing.
 *
 * A second call while one is asking answers the first one No, and a screen
 * that goes away while asking answers No too: nothing else would settle the
 * promise for a caller that outlives it.
 *
 * `readConsent` is `useFrappAiChoice().readConsent`, passed in so this holds
 * no read of its own.
 */
export function useAiConsentPrompt(
  readConsent: () => Promise<AiConsentState | null>,
): {
  ensureConsent: () => Promise<boolean>;
  /** Meet Frapp Intelligence should be up. */
  asking: boolean;
  /** The member answered, or closed it (`false`). */
  answer: (on: boolean) => void;
} {
  const [asking, setAsking] = useState(false);
  const settle = useRef<((on: boolean) => void) | null>(null);

  const answer = useCallback((on: boolean) => {
    setAsking(false);
    settle.current?.(on);
    settle.current = null;
  }, []);

  useEffect(
    () => () => {
      settle.current?.(false);
      settle.current = null;
    },
    [],
  );

  const ensureConsent = useCallback(async (): Promise<boolean> => {
    const state = await readConsent();
    if (!state) return false;
    if (state.answer === "yes") return true;
    settle.current?.(false);
    return new Promise<boolean>((resolve) => {
      settle.current = resolve;
      setAsking(true);
    });
  }, [readConsent]);

  return { ensureConsent, asking, answer };
}
