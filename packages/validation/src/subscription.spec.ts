import { describe, expect, it } from "vitest";
import {
  SUBSCRIPTION_GRACE_PERIOD_MS,
  SUBSCRIPTION_REFUSALS,
  isChatOnly,
  subscriptionRefusalFromServerMessage,
  worksUntil,
  type ChapterPlanState,
} from "./subscription";

const FAILED = "2026-11-01T14:00:00.000Z";
const failedAt = Date.parse(FAILED);
const owing: ChapterPlanState = {
  subscription_status: "past_due",
  past_due_since: FAILED,
};

/** What a chapter gets while it pays, owes and doesn't pay (#8877). */
describe("isChatOnly", () => {
  it("leaves everything on while the plan runs", () => {
    expect(isChatOnly({ subscription_status: "active" })).toBe(false);
    // A stale lapse date on a chapter that paid locks nothing.
    expect(isChatOnly({ ...owing, subscription_status: "active" })).toBe(false);
  });

  it("is chat only once a plan ended, or never started", () => {
    expect(isChatOnly({ subscription_status: "canceled" })).toBe(true);
    expect(isChatOnly({ subscription_status: "incomplete" })).toBe(true);
  });

  it("keeps everything for three days after a charge fails", () => {
    const end = failedAt + SUBSCRIPTION_GRACE_PERIOD_MS;
    expect(worksUntil(owing)?.getTime()).toBe(end);
    expect(isChatOnly(owing, end - 1)).toBe(false);
    expect(isChatOnly(owing, end)).toBe(true);
  });

  it("gives a founding chapter with no card the same three days, and a new one none", () => {
    const pending = { ...owing, first_charge_pending: true };
    const founding = { ...pending, billing_start: "founding" as const };
    const fresh = { ...pending, billing_start: "new" as const };
    expect(isChatOnly(founding, failedAt + 1)).toBe(false);
    expect(isChatOnly(fresh, failedAt + 1)).toBe(true);
    // A new chapter that has paid before gets the three days like any other.
    expect(
      isChatOnly({ ...fresh, first_charge_pending: false }, failedAt + 1),
    ).toBe(false);
  });

  it("never locks a chapter out over a date it can't read", () => {
    for (const past_due_since of [null, undefined, "not a date"]) {
      const chapter = { ...owing, past_due_since };
      expect(worksUntil(chapter)).toBeNull();
      expect(isChatOnly(chapter)).toBe(false);
    }
  });
});

describe("subscriptionRefusalFromServerMessage", () => {
  // Installed builds match these sentences, so they are pinned word for word.
  it("recognises every refusal the guard can throw", () => {
    const codeOf = (message: string) =>
      subscriptionRefusalFromServerMessage(message)?.code;
    expect(
      codeOf("Chapter subscription is canceled; this chapter is read-only."),
    ).toBe("chapter.subscription.canceled");
    expect(
      codeOf(
        "Chapter subscription is past due; write actions are blocked until payment is resolved.",
      ),
    ).toBe("chapter.subscription.write_locked");
    expect(
      codeOf(
        "Chapter subscription is not active; complete checkout to use this feature.",
      ),
    ).toBe("chapter.subscription.required");
    expect(
      new Set(Object.values(SUBSCRIPTION_REFUSALS).map(({ code }) => code))
        .size,
    ).toBe(3);
  });

  it("does not match on a prefix, which would claim a BillingService 400", () => {
    for (const message of [
      "Chapter subscription is past due, not cancelled. Update the payment method from the billing portal.",
      "Chapter subscription",
    ]) {
      expect(subscriptionRefusalFromServerMessage(message)).toBeNull();
    }
  });

  it("returns null for the other 403s on these routes, which keep their retry", () => {
    for (const message of [
      "No roles assigned",
      "Chapter context is required",
      "Your chapter isn't tracking study hours right now.",
      "",
      null,
      undefined,
    ]) {
      expect(subscriptionRefusalFromServerMessage(message)).toBeNull();
    }
  });
});
