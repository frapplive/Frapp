"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { SubscriptionStatus } from "@repo/validation";

/**
 * Stripe's return to Plan and billing (`billingReturnUrl`: `?checkout=success`
 * or `cancelled` from Checkout, `returned` from the Portal), and the wait for
 * the webhook that follows it (#860), ported from today's plan panel
 * (`apps/web/components/billing/plan-panel.tsx`) with its rules unchanged, so
 * the new Settings (3F10, #7713) waits exactly as today's page does.
 *
 * Stripe confirms the subscription over a webhook, not on the redirect, so
 * the chapter is briefly still `incomplete` when the officer lands back.
 * The wait polls for the flip instead of asserting it, and is bounded on
 * purpose: an unbounded poll on a webhook that never arrives is an
 * invisible failure.
 *
 * Web only: the phone's Plan and billing is read-only and sends nobody to
 * Stripe, so nothing returns to it.
 */
export const ACTIVATION_POLL_INTERVAL_MS = 3_000;
export const ACTIVATION_POLL_ATTEMPTS = 10;
/** How often the page reads again after the Portal, with nothing to wait on. */
export const SETTLE_POLL_ATTEMPTS = 3;

export type CheckoutOutcome = "success" | "cancelled" | "returned" | null;

/** The address's `?checkout=`, or `null` for anything Stripe doesn't send. */
export function readCheckoutOutcome(
  value: string | null | undefined,
): CheckoutOutcome {
  if (value === "success") return "success";
  if (value === "cancelled") return "cancelled";
  if (value === "returned") return "returned";
  return null;
}

/**
 * Whether this visit waits on Stripe: a first activation through Checkout
 * (`success` while the chapter still reads `incomplete` or `canceled`, the
 * two statuses that recover through checkout, #929), or a lapsed chapter
 * that just fixed its payment in the Portal (`returned` while `past_due`).
 *
 * Keyed on the status as well as the address: keyed on the address alone, a
 * stale `?checkout=success` bookmark hijacked the screen of a chapter that
 * had since lapsed, or that was already active. `returned` is narrowed to
 * `past_due` because a healthy chapter that cancels in the Portal reads back
 * `canceled` in seconds, and must get its Restart button, not a spinner.
 */
export function awaitingStripe(
  outcome: CheckoutOutcome,
  status: SubscriptionStatus | null,
): boolean {
  const usesCheckout = status === "incomplete" || status === "canceled";
  return (
    (outcome === "success" && usesCheckout) ||
    (outcome === "returned" && status === "past_due")
  );
}

export const CHECKOUT_RETURN_WORDS = {
  activating: "Payment received, activating your chapter",
  checkingUpdate: "Checking Stripe for your update",
  notConfirmed:
    "Stripe hasn't confirmed yet. If it persists, contact support with your Stripe receipt rather than paying a second time.",
  checkAgain: "Check again",
  notPaid: "I haven't paid yet",
  cleared: "Payment cleared",
  cancelled: "Your last checkout was cancelled. No charge was made.",
} as const;

/**
 * The wait and what it ends in, for a page that read `?checkout=` off its
 * address. Each tick invalidates both caches of the subscription status (the
 * chapter record every gate reads, and `/v1/billing/status`), so the page
 * never contradicts itself, and schedules the next by advancing `attempt`,
 * so polling stops on its own once the status flips or the budget runs out.
 */
export function useCheckoutReturn(
  outcome: CheckoutOutcome,
  status: SubscriptionStatus | null,
) {
  const queryClient = useQueryClient();
  const awaiting = awaitingStripe(outcome, status);
  const [attempt, setAttempt] = useState(0);
  // Back from the Portal with nothing lapsed, what changed there (a card, the
  // year, a cancel) comes over the same webhook, so the page reads again a few
  // times and says nothing about it.
  const settling = outcome === "returned" && status === "active";
  const polling =
    (awaiting && attempt < ACTIVATION_POLL_ATTEMPTS) ||
    (settling && attempt < SETTLE_POLL_ATTEMPTS);

  /*
   * Whether this visit watched the chapter go from not-active to active.
   * `success` is Checkout's own `success_url`, so it is "Payment cleared"
   * outright once active. `returned` is also where the Portal's Return lands
   * a healthy chapter that only downloaded a receipt or changed an address,
   * so it says "Payment cleared" only after this visit showed the wait.
   */
  const [sawWait, setSawWait] = useState(false);
  useEffect(() => {
    if (!awaiting) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- latch that this visit rendered the wait, so the confirmation is about a flip it witnessed
    setSawWait(true);
  }, [awaiting]);

  useEffect(() => {
    if (!polling) return;
    const timer = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["chapters"] });
      void queryClient.invalidateQueries({ queryKey: ["billing"] });
      setAttempt((n) => n + 1);
    }, ACTIVATION_POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [polling, attempt, queryClient]);

  return {
    /** The wait shows in place of the plan's action. */
    awaiting,
    polling,
    /** The budget ran out with Stripe still unconfirmed. */
    exhausted: awaiting && attempt >= ACTIVATION_POLL_ATTEMPTS,
    /** The wait's line while it polls. */
    waitLine:
      outcome === "returned"
        ? CHECKOUT_RETURN_WORDS.checkingUpdate
        : CHECKOUT_RETURN_WORDS.activating,
    /** "Payment cleared": the chapter is active after a checkout, or after a wait this visit showed. */
    cleared:
      status === "active" &&
      (outcome === "success" || (outcome === "returned" && sawWait)),
    /** The cancelled line, except for a past-due chapter, whose way back is the Portal. */
    cancelled: outcome === "cancelled" && status !== "past_due",
    /** Starts a fresh budget and asks Stripe's state again. */
    recheck: () => {
      setAttempt(0);
      void queryClient.invalidateQueries({ queryKey: ["chapters"] });
      void queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
  };
}
