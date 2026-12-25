import { describe, expect, it, vi } from "vitest";

const betaOff = vi.hoisted(() => ({ keys: ["dues"] as string[] }));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import {
  billingReturnUrl,
  cancelPlanLines,
  firstCharge,
  planAction,
  planLines,
  planMatrixModuleCount,
  planMatrixRows,
  planMatrixTitle,
  planName,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  summerRow,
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
    // The phone's, for any plan.
    expect(planName("active", "council", false)).toBe("Frapp");
  });

  it("reads Stripe's states in plain words, and Unknown quietly", () => {
    expect(subscriptionStatusLabel("past_due")).toBe("Past due");
    expect(subscriptionStatusLabel(undefined)).toBe("Unknown");
    expect(subscriptionStatusSymbol("past_due")).toBe("absent");
    expect(subscriptionStatusSymbol("canceled")).toBe("absent");
    expect(subscriptionStatusSymbol("incomplete")).toBe("waiting");
    expect(subscriptionStatusSymbol(null)).toBe("excused");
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
    const taken: PlanTerms = {
      ...monthly,
      next_charge_on: "2028-08-01",
      summer_off: { state: "taken", from: "2028-06-01", back_on: "2028-08-01" },
    };
    const off: PlanTerms = {
      ...taken,
      summer_off: { state: "on", from: "2028-06-01", back_on: "2028-08-01" },
    };
    const ending: PlanTerms = {
      ...monthly,
      next_charge_on: null,
      ends_on: "2027-10-31",
    };

    it.each<
      [
        string,
        PlanTerms,
        string,
        string | undefined,
        string,
        string | undefined,
      ]
    >([
      [
        "founding, no card",
        founding,
        "Founding chapter, 7 of 25",
        "Free until August 31, 2027",
        "Founding chapter, 7 of 25",
        "Free until August 31, 2027 · no card added",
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
        "Frapp Pro",
        "Free until January 22, 2027",
        "Frapp",
        "Free until January 22, 2027 · no card added",
      ],
      [
        "a council, once it is approved",
        {
          ...founding,
          plan: "council",
          billing_start: "council",
          founding_number: null,
        },
        "Frapp Council",
        "Free until August 31, 2027",
        "Frapp",
        "Free until August 31, 2027 · no card added",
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
        "a half price month",
        { ...monthly, half_off_next: true },
        "Frapp Pro, monthly",
        "$19.50 on November 1, 2027, then $39",
        "Frapp",
        "Renews November 1, 2027",
      ],
      [
        "a summer off that hasn't begun",
        taken,
        "Frapp Pro, monthly",
        "$39 on August 1, 2028",
        "Frapp",
        "Summer off from June 1, 2028",
      ],
      [
        "canceled, still running",
        ending,
        "Frapp ends October 31, 2027",
        undefined,
        "Frapp ends October 31, 2027",
        undefined,
      ],
      [
        "on us",
        { billing_start: "on_us" },
        "Frapp Pro",
        "Nothing to pay",
        "Frapp",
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

    it("says what an unpaid chapter owes, and its last day", () => {
      const lines = (terms: PlanTerms) =>
        planLines(
          "past_due",
          { ...terms, works_until: "2027-11-04" },
          true,
          now,
        );
      const meta = "Frapp ends November 4, 2027";
      expect(lines(monthly)).toEqual({
        name: "The card didn't go through",
        meta,
      });
      expect(lines({ ...monthly, ends_on: "2027-10-31" })?.name).toBe(
        "The card didn't go through",
      );
      expect(lines(founding)).toEqual({
        name: "Free period ended August 31, 2027",
        meta,
      });
    });

    it("says a chat only chapter is, whatever its plan was", () => {
      const since = { chatOnly: true, since: "2027-10-31" };
      const said = {
        name: "Chat only since October 31, 2027",
        meta: undefined,
      };
      expect(planLines("canceled", monthly, true, now, since)).toEqual(said);
      expect(planLines("past_due", undefined, false, now, since)).toEqual(said);
      expect(
        planLines("incomplete", undefined, true, now, {
          chatOnly: true,
          since: null,
        })?.name,
      ).toBe("Chat only");
    });

    it("says when a chapter on its summer off is back, and not that it ended", () => {
      const chatOnly = { chatOnly: true, since: "2028-05-31" };
      expect(planLines("active", off, true, now, chatOnly)).toEqual({
        name: "Summer off",
        meta: "Back August 1, 2028 · $39 a month",
      });
      expect(planLines("active", off, false, now, chatOnly)).toEqual({
        name: "Summer off",
        meta: "Back August 1, 2028",
      });
      expect(planAction("active", off, true)).toMatchObject({
        to: { to: "come_back", free: false },
        label: "Come back now",
      });

      const given = {
        ...off,
        summer_off: { ...off.summer_off!, free_after: true },
      };
      expect(
        planLines("active", given, true, now, { chatOnly: true, since: null })
          ?.meta,
      ).toBe("Back August 1, 2028");
      expect(planAction("active", given, true)?.to).toEqual({
        to: "come_back",
        free: true,
      });
    });

    it("gives the summer off a row to take it, then to undo it", () => {
      const open = {
        ...monthly,
        summer_off: { ...taken.summer_off!, state: "open" as const },
      };
      expect(planLines("active", open, false, now)?.meta).toBe(
        "Renews November 1, 2027, or August 1, 2028 with the summer off",
      );
      expect(summerRow(open, now)).toEqual({
        taken: false,
        title: "Summer off",
        meta: "Chat only from June 1, 2028 · $39 on August 1, 2028",
        label: "Take summer off",
        change: { change: "take_offer", offer: "summer_off" },
      });
      expect(summerRow(taken, now)).toMatchObject({
        taken: true,
        title: "Summer off from June 1, 2028",
        label: "Undo",
        change: { change: "end_summer_off" },
      });
      expect(summerRow(off, now)).toBeNull();
      // Going yearly would charge at once.
      expect(planAction("active", taken)).toBeNull();
    });

    it("says on the cancel screen when the plan ends, and its one offer", () => {
      const last = { cancel_ends_on: "2027-10-31" };
      expect(
        cancelPlanLines({ ...monthly, ...last, offer: "half_off" }, now),
      ).toEqual({
        ends: "Paid through October 31, 2027.",
        offer: {
          kind: "half_off",
          title: "Half off one month",
          meta: "$19.50 on November 1, 2027, then $39 a month",
          take: "Take half off",
        },
      });
      expect(
        cancelPlanLines({ ...carded, cancel_ends_on: "2027-08-31" }, now),
      ).toEqual({ ends: "Free until August 31, 2027.", offer: null });
      expect(cancelPlanLines({ ...off, cancel_ends_on: null }, now).ends).toBe(
        "Ends today.",
      );
    });

    it("says nothing before the terms are read", () => {
      expect(planLines("active", undefined, true, now)).toBeNull();
      expect(planLines("past_due", undefined, true, now)).toBeNull();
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
        ["active", ending, { to: "keep" }, "Keep plan"],
        ["past_due", founding, card, "Add card"],
        ["past_due", monthly, card, "Fix card"],
        ["past_due", undefined, card, "Fix card"],
        ["canceled", monthly, checkout, "Bring it back"],
        ["incomplete", undefined, checkout, "Complete checkout"],
      ];
      for (const [status, terms, to, label] of cases) {
        expect(planAction(status, terms)).toMatchObject({ to, label });
      }
      // Paused, then chat only: the card is what brings it back.
      expect(planAction("past_due", founding, true)).toMatchObject({
        to: card,
        label: "Bring it back",
      });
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
