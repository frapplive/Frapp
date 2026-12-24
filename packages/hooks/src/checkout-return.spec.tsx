/**
 * Stripe's return to Plan and billing (#860, ported to the new Settings in
 * #7713): today's plan panel's rules, now shared. The wait is gated on the
 * status, `returned` clears only after this visit showed the wait, and the
 * poll is bounded.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubscriptionStatus } from "@repo/validation";
import {
  ACTIVATION_POLL_ATTEMPTS,
  ACTIVATION_POLL_INTERVAL_MS,
  CHECKOUT_RETURN_WORDS as WORDS,
  awaitingStripe,
  readCheckoutOutcome,
  useCheckoutReturn,
  type CheckoutOutcome,
} from "./checkout-return";

let client: QueryClient;
let invalidate: ReturnType<typeof vi.spyOn>;

function mount(outcome: CheckoutOutcome, status: SubscriptionStatus | null) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    (props: { outcome: CheckoutOutcome; status: SubscriptionStatus | null }) =>
      useCheckoutReturn(props.outcome, props.status),
    { wrapper, initialProps: { outcome, status } },
  );
}

const tick = () =>
  act(() => {
    vi.advanceTimersByTime(ACTIVATION_POLL_INTERVAL_MS);
  });

describe("Stripe's return", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    client = new QueryClient();
    invalidate = vi.spyOn(client, "invalidateQueries");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads only the outcomes Stripe sends", () => {
    expect(readCheckoutOutcome("success")).toBe("success");
    expect(readCheckoutOutcome("cancelled")).toBe("cancelled");
    expect(readCheckoutOutcome("returned")).toBe("returned");
    expect(readCheckoutOutcome("changed")).toBe("changed");
    expect(readCheckoutOutcome("other")).toBeNull();
    expect(readCheckoutOutcome(null)).toBeNull();
  });

  it("waits on a success only while the chapter recovers through checkout", () => {
    expect(awaitingStripe("success", "incomplete")).toBe(true);
    expect(awaitingStripe("success", "canceled")).toBe(true);
    expect(awaitingStripe("success", "active")).toBe(false);
    expect(awaitingStripe("success", "past_due")).toBe(false);
    expect(awaitingStripe("success", null)).toBe(false);
    expect(awaitingStripe("returned", "past_due")).toBe(true);
    expect(awaitingStripe("returned", "canceled")).toBe(false);
    expect(awaitingStripe("cancelled", "incomplete")).toBe(false);
  });

  it("polls a success until the status turns active, then says it cleared", () => {
    const { result, rerender } = mount("success", "incomplete");
    expect(result.current.awaiting).toBe(true);
    expect(result.current.polling).toBe(true);
    expect(result.current.waitLine).toBe(WORDS.activating);
    expect(result.current.cleared).toBe(false);

    tick();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chapters"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["billing"] });
    tick();
    expect(invalidate).toHaveBeenCalledTimes(4);

    rerender({ outcome: "success", status: "active" });
    expect(result.current.awaiting).toBe(false);
    expect(result.current.cleared).toBe(true);
    tick();
    // The flip stopped the poll.
    expect(invalidate).toHaveBeenCalledTimes(4);
  });

  it("stops after its budget and starts a fresh one on Check again", () => {
    const { result } = mount("success", "incomplete");
    for (let i = 0; i < ACTIVATION_POLL_ATTEMPTS; i += 1) tick();
    expect(result.current.exhausted).toBe(true);
    expect(result.current.polling).toBe(false);
    const calls = invalidate.mock.calls.length;
    tick();
    expect(invalidate).toHaveBeenCalledTimes(calls);

    act(() => result.current.recheck());
    expect(result.current.exhausted).toBe(false);
    expect(result.current.polling).toBe(true);
  });

  it("shows no wait for a stale success on a chapter already active", () => {
    const { result } = mount("success", "active");
    expect(result.current.awaiting).toBe(false);
    expect(result.current.polling).toBe(false);
    tick();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("says a returned payment cleared only after this visit showed the wait", () => {
    // A healthy chapter back from the Portal: nothing was paid.
    const healthy = mount("returned", "active");
    expect(healthy.result.current.awaiting).toBe(false);
    expect(healthy.result.current.cleared).toBe(false);

    // A lapsed chapter that fixed its card: the wait, then the flip.
    const lapsed = mount("returned", "past_due");
    expect(lapsed.result.current.awaiting).toBe(true);
    expect(lapsed.result.current.waitLine).toBe(WORDS.checkingUpdate);
    lapsed.rerender({ outcome: "returned", status: "active" });
    expect(lapsed.result.current.cleared).toBe(true);
  });

  it.each([
    ["a card added early", "returned", "active"],
    ["a plan changed", "changed", "active"],
    ["a plan changed while past due", "changed", "past_due"],
  ] as const)(
    "reads again after %s in the Portal, and says nothing about it",
    (_label, outcome, status) => {
      const { result } = mount(outcome, status);
      for (let i = 0; i < ACTIVATION_POLL_ATTEMPTS + 2; i += 1) tick();
      expect(invalidate).toHaveBeenCalledTimes(ACTIVATION_POLL_ATTEMPTS * 2);
      expect(result.current.awaiting).toBe(false);
      expect(result.current.exhausted).toBe(false);
      expect(result.current.cleared).toBe(false);
    },
  );

  it("says a cancelled checkout, except to a past-due chapter", () => {
    expect(mount("cancelled", "incomplete").result.current.cancelled).toBe(
      true,
    );
    expect(mount("cancelled", "canceled").result.current.awaiting).toBe(false);
    expect(mount("cancelled", "past_due").result.current.cancelled).toBe(false);
    expect(mount(null, "incomplete").result.current.cancelled).toBe(false);
  });
});
