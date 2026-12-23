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
  freePlan,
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
  it("names Frapp Pro only for the two statuses that hold the subscription", () => {
    expect(planName("active")).toBe("Frapp Pro");
    expect(planName("past_due")).toBe("Frapp Pro");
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

  it("dates the lapse after the status", () => {
    expect(
      planMeta({ status: "past_due", pastDueSince: "2026-10-01T12:00:00Z" }),
    ).toMatch(/^Past due · Past due since /);
    expect(planMeta({ status: "active", pastDueSince: null })).toBe("Active");
    expect(planMeta({ status: null, pastDueSince: null })).toBe("Unknown");
  });

  describe("a chapter with no subscription (#8877)", () => {
    const now = new Date(2026, 11, 23, 12);
    const founding = {
      subscription_id: null,
      billing_start: "founding",
      founding_number: 7,
      active_through: "2027-08-31",
    } as const;

    it("reads a founding chapter by its number and its last free day", () => {
      expect(freePlan("active", founding, now)).toEqual({
        name: "Founding chapter, 7 of 25",
        meta: "Free until August 31, 2027",
      });
    });

    it("reads a later chapter by its first 30 days", () => {
      expect(
        freePlan(
          "active",
          {
            billing_start: "new",
            founding_number: null,
            active_through: "2027-01-22",
          },
          now,
        ),
      ).toEqual({ name: "First 30 days", meta: "Free until January 22, 2027" });
    });

    it("keeps the last day free, and says it ended the day after", () => {
      const at = (day: number, month: number) =>
        freePlan("active", founding, new Date(2027, month, day, 23))?.meta;
      expect(at(31, 7)).toBe("Free until August 31");
      expect(at(1, 8)).toBe("Free period ended August 31");
    });

    it("has nothing to pay for one that is on us, or on an API without terms", () => {
      const nothing = { name: "Frapp Pro", meta: "Nothing to pay" };
      expect(freePlan("active", { billing_start: "on_us" }, now)).toEqual(
        nothing,
      );
      expect(freePlan("active", {}, now)).toEqual(nothing);
    });

    it("is not free with a subscription, once lapsed, or while unread", () => {
      expect(
        freePlan("active", { ...founding, subscription_id: "sub_1" }, now),
      ).toBeNull();
      expect(freePlan("past_due", founding, now)).toBeNull();
      expect(freePlan("canceled", founding, now)).toBeNull();
      expect(freePlan("active", undefined, now)).toBeNull();
    });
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
    expect(planAction("active", true)).toMatchObject({
      kind: "portal",
      label: WORDS.manage,
      ask: null,
    });
    // The Portal refuses a chapter with no customer, and an unknown status
    // is most likely a paying chapter: neither gets a button.
    expect(planAction("active", false)).toBeNull();
    expect(planAction(null, false)).toBeNull();
  });

  it("says how to cancel by the plan, and guesses nothing while it reads", () => {
    expect(
      cancelLine({
        status: "active",
        subscriptionId: "sub",
        billingRead: "success",
      }),
    ).toEqual({ kind: "stripe", line: WORDS.cancelInStripe(WORDS.manage) });
    expect(
      cancelLine({
        status: "past_due",
        subscriptionId: "sub",
        billingRead: "success",
      }),
    ).toEqual({
      kind: "stripe",
      line: WORDS.cancelInStripe(WORDS.updatePayment),
    });
    expect(
      cancelLine({
        status: "active",
        subscriptionId: null,
        billingRead: "success",
      }),
    ).toEqual({ kind: "nothing" });
    expect(
      cancelLine({
        status: "active",
        subscriptionId: null,
        billingRead: "pending",
      }),
    ).toEqual({ kind: "loading" });
    expect(
      cancelLine({
        status: "canceled",
        subscriptionId: null,
        billingRead: "pending",
      }),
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
    for (const missing of [
      "dues",
      "academics",
      "risk",
      "onboarding",
      "billing",
    ])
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
