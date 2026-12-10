import { describe, expect, it } from "vitest";
import {
  POINTS_HOURS_WORDS as WORDS,
  goalOfView,
  goalProblem,
  goalRoleRows,
  goalText,
  goalValue,
  goalView,
  goalWithEveryone,
  goalWithRole,
  goalWithoutRole,
  limitsPatch,
  pointsHoursAccess,
  pointsTermOf,
  ruleProblem,
  rulesFootnote,
  rulesOf,
} from "./points-hours-settings";

const DEFAULT = { point: "point", points: "points" };
const MERITS = { point: "merit", points: "merits" };

describe("Points and hours' model (3F9, #7451)", () => {
  it("names points in the chapter's own word, the default until read", () => {
    expect(pointsTermOf(undefined)).toEqual(DEFAULT);
    expect(
      pointsTermOf({
        org_archetype: "ifc",
        vocabulary: { point: "merit", points: "merits" },
      }),
    ).toEqual(MERITS);
    expect(WORDS.goalLabel("points", MERITS)).toBe("Merits goal");
    expect(WORDS.flagLabel(MERITS)).toContain("merits");
    expect(WORDS.rateLabel(MERITS)).toBe("Minutes of service per merit");
  });

  it("works the point rate for a real member", () => {
    expect(WORDS.rateLine(30, DEFAULT)).toBe(
      "A 3-hour shift earns 6 points, and 10 points take 5 hours. Entries already approved keep theirs.",
    );
    expect(WORDS.rateLine(180, MERITS)).toContain("earns 1 merit");
  });

  it("reads the rules with today's defaults and hides a missing proof switch", () => {
    const empty = rulesOf(undefined);
    expect(empty.proof).toBeNull();
    expect(empty.rate).toBeGreaterThan(0);
    const read = rulesOf({
      points: {
        adjustment_rate_limit_per_hour: 5,
        anomaly_threshold: 200,
        prediction_max_stake: 25,
      },
      service: { minutes_per_point: 45 },
      workflows: [{ key: "wf_hours_receipt", label: "", enabled: true }],
    });
    expect(read).toEqual({ adjustments: 5, flag: 200, rate: 45, proof: true });
    expect(limitsPatch(read, "flag", 300)).toEqual({
      points: { adjustment_rate_limit_per_hour: 5, anomaly_threshold: 300 },
    });
  });

  it("checks a number when it's sent, and takes an empty goal as none", () => {
    expect(ruleProblem("0", 1, 10)).toBe("Use a whole number from 1.");
    expect(ruleProblem("11", 1, 10)).toBe("Use 10 or less.");
    expect(ruleProblem("4", 1, 10)).toBeNull();
    expect(goalProblem("study", "")).toBeNull();
    expect(goalProblem("study", "81")).toBe("Use 80 or less.");
  });

  it("says a goal's value in its unit, and the roles that differ", () => {
    expect(goalValue("points", { everyone: null, roles: [] }, DEFAULT)).toBe(
      "No goal",
    );
    expect(goalValue("points", { everyone: 120, roles: [] }, MERITS)).toBe(
      "120 merits",
    );
    expect(
      goalValue("service", { everyone: 1200, roles: [{}, {}] }, DEFAULT),
    ).toBe("20 hours, 2 roles differ");
    expect(goalValue("study", { everyone: 60, roles: [] }, DEFAULT)).toBe(
      "1 hour a week",
    );
    expect(goalText("service", 600)).toBe("10");
    expect(goalText("points", null)).toBe("");
  });

  it("maps goals to their views and back", () => {
    expect(goalView("service")).toBe("goal-service");
    expect(goalOfView("goal-study")).toBe("study");
    expect(goalOfView("ledger")).toBeNull();
  });

  it("changes one part of a goal and keeps the rest", () => {
    const current = {
      everyone: 600,
      roles: [{ role_id: "r1", target: 1200 }],
    };
    expect(goalWithEveryone("service", 20)(current)).toEqual({
      everyone: 1200,
      roles: current.roles,
    });
    expect(goalWithRole("service", "r2", null)(current).roles).toEqual([
      { role_id: "r1", target: 1200 },
      { role_id: "r2", target: null },
    ]);
    expect(goalWithRole("service", "r1", 5)(current).roles).toEqual([
      { role_id: "r1", target: 300 },
    ]);
    expect(goalWithoutRole("r1")(current).roles).toEqual([]);
  });

  it("lists saved role goals, then added ones, and the roles left", () => {
    const shown = goalRoleRows(
      "points",
      { everyone: 10, roles: [{ role_id: "gone", target: 5 }] },
      ["r2"],
      [
        { id: "r1", name: "New member" },
        { id: "r2", name: "Alumni" },
      ],
    );
    expect(shown.rows).toEqual([
      { roleId: "gone", name: "Removed role", text: "5", unsaved: false },
      { roleId: "r2", name: "Alumni", text: "", unsaved: true },
    ]);
    expect(shown.unset.map((role) => role.id)).toEqual(["r1"]);
    expect(shown.full).toBe(false);
  });

  it("reads with chapter-config:view and changes with :manage", () => {
    expect(pointsHoursAccess(["chapter-config:view"])).toEqual({
      reads: true,
      manages: false,
      roles: false,
    });
    expect(pointsHoursAccess(["*"]).manages).toBe(true);
    expect(rulesFootnote(false)).toBe(
      "Changes are recorded in Logs. Your role can't change these.",
    );
  });
});
