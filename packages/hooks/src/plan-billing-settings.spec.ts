import { describe, expect, it, vi } from "vitest";

const betaOff = vi.hoisted(() => ({ keys: ["dues"] as string[] }));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import {
  PLAN_BILLING_WORDS as WORDS,
  billingReturnUrl,
  cancelLine,
  lapseBanner,
  planAction,
  planMatrixModuleCount,
  planMatrixRows,
  planMatrixTitle,
  planMeta,
  planName,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
} from "./plan-billing-settings";

/** Plan and billing's shared rules (3F10, #7452), today's page's behaviour. */
describe("Plan and billing's rules", () => {
  it("names Pro only for the two statuses that hold the subscription", () => {
    expect(planName("active")).toBe("Pro");
    expect(planName("past_due")).toBe("Pro");
    expect(planName("incomplete")).toBe("No subscription");
    expect(planName("canceled")).toBe("No subscription");
    expect(planName(null)).toBe("Subscription");
  });

  it("reads Stripe's states in plain words, and Unknown quietly", () => {
    expect(subscriptionStatusLabel("past_due")).toBe("Past due");
    expect(subscriptionStatusLabel(undefined)).toBe("Unknown");
    expect(subscriptionStatusSymbol("past_due")).toBe("absent");
    expect(subscriptionStatusSymbol("canceled")).toBe("absent");
    expect(subscriptionStatusSymbol("incomplete")).toBe("waiting");
    expect(subscriptionStatusSymbol(null)).toBe("excused");
  });

  it("banners a lapse only, and never an unresolved status", () => {
    expect(lapseBanner("past_due")).toBe(WORDS.pastDueBanner);
    expect(lapseBanner("canceled")).toBe(WORDS.canceledBanner);
    expect(lapseBanner("incomplete")).toBeNull();
    expect(lapseBanner("active")).toBeNull();
    expect(lapseBanner(null)).toBeNull();
  });

  it("dates the lapse and says a Frapp-turned-on plan has nothing to pay", () => {
    expect(
      planMeta({
        status: "past_due",
        pastDueSince: "2026-10-01T12:00:00Z",
        complimentary: false,
      }),
    ).toMatch(/^Past due since /);
    expect(
      planMeta({ status: "active", pastDueSince: null, complimentary: true }),
    ).toBe(WORDS.complimentary);
    expect(
      planMeta({ status: "active", pastDueSince: null, complimentary: false }),
    ).toBeNull();
  });

  it("splits recovery by status (#929)", () => {
    expect(planAction("past_due", false)).toMatchObject({
      kind: "portal",
      label: WORDS.updatePayment,
    });
    expect(planAction("canceled", false)).toMatchObject({
      kind: "checkout",
      label: WORDS.restart,
    });
    expect(planAction("incomplete", false)).toMatchObject({
      kind: "checkout",
      label: WORDS.completeCheckout,
    });
    expect(planAction("active", false)).toMatchObject({
      kind: "portal",
      label: WORDS.manage,
      ask: null,
    });
    // The Portal refuses a chapter with no customer, and an unknown status
    // is most likely a paying chapter: neither gets a button.
    expect(planAction("active", true)).toBeNull();
    expect(planAction(null, false)).toBeNull();
  });

  it("says how to cancel by the plan, and guesses nothing while it reads", () => {
    expect(
      cancelLine({ status: "active", customerId: "cus", billingRead: "success" }),
    ).toEqual({ kind: "stripe", line: WORDS.cancelInStripe(WORDS.manage) });
    expect(
      cancelLine({
        status: "past_due",
        customerId: "cus",
        billingRead: "success",
      }),
    ).toEqual({
      kind: "stripe",
      line: WORDS.cancelInStripe(WORDS.updatePayment),
    });
    expect(
      cancelLine({ status: "active", customerId: null, billingRead: "success" }),
    ).toEqual({ kind: "frapp" });
    expect(
      cancelLine({ status: "active", customerId: null, billingRead: "pending" }),
    ).toEqual({ kind: "loading" });
    expect(
      cancelLine({ status: "canceled", customerId: null, billingRead: "pending" }),
    ).toEqual({ kind: "nothing" });
  });

  it("names the table for a paid chapter, and sells it to the rest", () => {
    expect(planMatrixTitle(true)).toBe("What your plan includes");
    expect(planMatrixTitle(false)).toBe("What the subscription unlocks");
  });

  it("sells only paid modules with a place in the app, and none beta-off", () => {
    const rows = planMatrixRows();
    expect(rows[0]).toMatchObject({ key: "free", pro: false });
    expect(rows[0]?.label).toContain("Chat");
    const paid = rows.slice(1).map((row) => row.key);
    expect(paid).toEqual(
      expect.arrayContaining(["events", "tasks", "polls", "rush", "reports"]),
    );
    for (const missing of ["dues", "academics", "risk", "onboarding", "billing"])
      expect(paid).not.toContain(missing);
    expect(rows.slice(1).every((row) => row.pro)).toBe(true);
    expect(planMatrixModuleCount()).toBe(5 + paid.length);
  });

  it("lists no Dues even off the beta list: it has no front end (#7928)", () => {
    betaOff.keys = [];
    expect(planMatrixRows().map((row) => row.key)).not.toContain("dues");
    betaOff.keys = ["dues"];
  });

  it("sends Stripe back to today's page", () => {
    expect(billingReturnUrl("https://app.test", "success")).toBe(
      "https://app.test/settings?tab=billing&checkout=success",
    );
  });
});
