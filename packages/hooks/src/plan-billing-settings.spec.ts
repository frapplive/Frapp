import { describe, expect, it, vi } from "vitest";

const betaOff = vi.hoisted(() => ({ keys: ["dues"] as string[] }));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import {
  PLAN_BILLING_WORDS as WORDS,
  billingReturnUrl,
  firstCharge,
  lapseBanner,
  planAction,
  planLines,
  planMatrixModuleCount,
  planMatrixRows,
  planMatrixTitle,
  planMeta,
  planName,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  type PlanTerms,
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
    expect(lapseBanner("past_due", true)).toBe(WORDS.freeEndedBanner);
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

  describe("what a chapter pays, and when (#8877)", () => {
    const now = new Date(2026, 11, 23, 12);
    const founding: PlanTerms = {
      subscription_id: "sub_1",
      billing_start: "founding",
      founding_number: 7,
      active_through: "2027-08-31",
      billing_interval: "month",
      card_on_file: false,
      first_charge_pending: true,
      next_charge_on: "2027-09-01",
      ends_on: null,
    };
    const carded: PlanTerms = { ...founding, card_on_file: true };
    const monthly: PlanTerms = {
      ...carded,
      first_charge_pending: false,
      active_through: "2027-10-31",
      next_charge_on: "2027-11-01",
    };
    const ending: PlanTerms = {
      ...monthly,
      next_charge_on: null,
      ends_on: "2027-10-31",
    };

    it.each<[string, PlanTerms, string, string, string, string]>([
      [
        "founding, no card",
        founding,
        "Founding chapter, 7 of 25",
        "Free until August 31, 2027",
        "Founding chapter, 7 of 25",
        "Free until August 31, 2027",
      ],
      [
        "a later chapter, before its subscription opens",
        {
          ...founding,
          subscription_id: null,
          billing_interval: null,
          billing_start: "new",
          founding_number: null,
          active_through: "2027-01-22",
        },
        "First 30 days",
        "Free until January 22, 2027",
        "First 30 days",
        "Free until January 22, 2027",
      ],
      [
        "founding, with a card",
        carded,
        "Founding chapter, 7 of 25",
        "First charge September 1, 2027 · $39",
        "Founding chapter, 7 of 25",
        "Free until August 31, 2027",
      ],
      [
        "monthly",
        monthly,
        "Frapp Pro, monthly",
        "$39 on November 1, 2027",
        "Frapp",
        "Renews November 1, 2027",
      ],
      [
        "yearly",
        { ...monthly, billing_interval: "year", next_charge_on: "2028-08-01" },
        "Frapp Pro, yearly",
        "$390 on August 1, 2028",
        "Frapp",
        "Renews August 1, 2028",
      ],
      [
        "canceled, still running",
        ending,
        "Ends October 31, 2027",
        "Read-only after that",
        "Ends October 31, 2027",
        "Read-only after that",
      ],
      [
        "on us",
        { billing_start: "on_us" },
        "Frapp Pro",
        "Nothing to pay",
        "Frapp Pro",
        "Nothing to pay",
      ],
    ])(
      "reads %s on web and, with no price, on the phone",
      (_label, terms, name, meta, phoneName, phoneMeta) => {
        expect(planLines("active", terms, true, now)).toEqual({ name, meta });
        expect(planLines("active", terms, false, now)).toEqual({
          name: phoneName,
          meta: phoneMeta,
        });
      },
    );

    it("keeps the last day free, and says it ended once Stripe paused it", () => {
      const at = (status: "active" | "past_due", day: number, month: number) =>
        planLines(status, founding, true, new Date(2027, month, day, 23))?.meta;
      expect(at("active", 31, 7)).toBe("Free until August 31");
      expect(at("active", 1, 8)).toBe("Free period ended August 31");
      expect(at("past_due", 1, 8)).toBe("Free period ended August 31");
    });

    it("says when a past-due plan that was canceled ends", () => {
      const canceled = { ...monthly, ends_on: "2027-10-31" };
      expect(planLines("past_due", canceled, true, now)?.name).toBe(
        "Ends October 31, 2027",
      );
    });

    it("says nothing for a lapsed plan, or before the terms are read", () => {
      expect(planLines("past_due", monthly, true, now)).toBeNull();
      expect(planLines("canceled", monthly, true, now)).toBeNull();
      expect(planLines("active", undefined, true, now)).toBeNull();
    });

    it("says when a card added now is charged, and what", () => {
      expect(firstCharge("active", founding, "month", now)).toBe(
        "September 1, 2027 · $39",
      );
      expect(firstCharge("active", founding, "year", now)).toBe(
        "September 1, 2027 · $390",
      );
      // Paused for having no card, or coming back through checkout.
      expect(firstCharge("past_due", founding, "month", now)).toBe(
        "Today · $39",
      );
      expect(firstCharge("canceled", monthly, "month", now)).toBe(
        "Today · $39",
      );
    });

    it("gives each state its one action, and only a chapter with no plan checkout (#929)", () => {
      const card = { to: "portal", flow: "update_card" };
      const checkout = { to: "checkout" };
      const cases: [
        Parameters<typeof planAction>[0],
        PlanTerms | undefined,
        object,
        string,
      ][] = [
        ["active", founding, card, "Add card"],
        ["active", carded, card, "Change"],
        ["active", monthly, { to: "portal", flow: "go_yearly" }, "Go yearly"],
        [
          "active",
          { ...monthly, billing_interval: "year" },
          { to: "portal" },
          "Change",
        ],
        ["active", ending, { to: "portal" }, "Keep plan"],
        ["past_due", founding, card, "Add card"],
        ["past_due", monthly, card, "Update payment method"],
        ["past_due", undefined, card, "Update payment method"],
        ["canceled", monthly, checkout, "Restart subscription"],
        ["incomplete", undefined, checkout, "Complete checkout"],
      ];
      for (const [status, terms, to, label] of cases) {
        expect(planAction(status, terms)).toMatchObject({ to, label });
      }
    });

    it("offers nothing to a chapter on us, or while it reads", () => {
      expect(planAction("active", { billing_start: "on_us" })).toBeNull();
      expect(planAction("active", {})).toBeNull();
      expect(planAction("active", undefined)).toBeNull();
      expect(planAction(null, founding)).toBeNull();
    });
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
