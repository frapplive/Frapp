import { describe, expect, it } from "vitest";
import type { ChapterCouncilRow } from "./use-council-chapters";
import {
  affiliationAskingWords,
  councilRowLines,
  councilRowMeta,
  councilRowStep,
  schoolAndCouncilLists,
} from "./school-and-council";

const council = (
  name: string,
  link: Record<string, unknown> | null,
  offered = false,
) =>
  ({
    council: {
      id: name,
      name,
      council_type: "ifc",
      verified: true,
      recruits: true,
    },
    offered,
    link,
  }) as unknown as ChapterCouncilRow;

describe("School and council (#7712)", () => {
  it("offers the step a council's link calls for", () => {
    expect(councilRowStep(council("A", null))).toBe("ask");
    expect(
      councilRowStep(
        council("A", { status: "ended", proposed_by_side: "chapter" }),
      ),
    ).toBe("ask");
    expect(
      councilRowStep(
        council("A", { status: "proposed", proposed_by_side: "chapter" }),
      ),
    ).toBe("cancel");
    expect(
      councilRowStep(
        council("A", { status: "proposed", proposed_by_side: "council" }),
      ),
    ).toBe("answer");
    expect(
      councilRowStep(
        council("A", { status: "suspended", proposed_by_side: "council" }),
      ),
    ).toBe("leave");
  });

  it("keeps standing school links and lists suggested councils first", () => {
    const lists = schoolAndCouncilLists({
      schools: [
        { link_id: "1", status: "declined", school: {} },
        { link_id: "2", status: "proposed", school: {} },
      ],
      councils: [
        council("Zeta", null),
        council("Beta", null),
        council("Alpha", null, true),
      ],
    } as never);
    expect(lists.schools.map((link) => link.link_id)).toEqual(["2"]);
    expect(lists.activeSchool).toBe(false);
    expect(lists.councils.map((row) => row.council.name)).toEqual([
      "Alpha",
      "Beta",
      "Zeta",
    ]);
  });

  it("says a council's type and where its link stands, not an ended one", () => {
    expect(
      councilRowMeta(
        council("A", { status: "accepted", proposed_by_side: "council" }),
      ),
    ).toMatch(/· Member$/);
    expect(
      councilRowMeta(
        council("A", { status: "ended", proposed_by_side: "council" }),
      ),
    ).not.toMatch(/Left/);
  });

  it("says the day a waiting link was asked or invited (#8916)", () => {
    const now = new Date("2026-12-24T12:00:00");
    const waiting = (side: string) =>
      councilRowMeta(
        council("A", {
          status: "proposed",
          proposed_by_side: side,
          created_at: "2026-12-23T18:00:00",
        }),
        now,
      );
    expect(waiting("chapter")).toMatch(/· Asked December 23$/);
    expect(waiting("council")).toMatch(/· Invited December 23$/);
  });

  it("keeps the day off the line about the council itself, for the phone", () => {
    const row = council("A", {
      status: "proposed",
      proposed_by_side: "chapter",
      created_at: "2026-12-23T18:00:00",
    });
    const lines = councilRowLines(row, new Date("2026-12-24T12:00:00"));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("Asked December 23");
  });

  it("doesn't call a council pending beside the day it was asked", () => {
    const pending = (link: Parameters<typeof council>[1]) => {
      const row = council("Interfraternity Council", link);
      return councilRowLines(
        { ...row, council: { ...row.council, verified: false } },
        new Date("2026-12-24T12:00:00"),
      );
    };
    expect(pending(null)).toEqual(["Pending approval"]);
    expect(
      pending({
        status: "proposed",
        proposed_by_side: "chapter",
        created_at: "2026-12-23T18:00:00",
      }),
    ).toEqual(["Asked December 23"]);
  });

  it("leaves the type out for a council named for it", () => {
    expect(
      councilRowMeta(
        council("Interfraternity Council", {
          status: "accepted",
          proposed_by_side: "council",
        }),
      ),
    ).toBe("Member");
  });

  it("asks in today's words", () => {
    expect(
      affiliationAskingWords({ kind: "unlink", linkId: "l", name: "NU" }),
    ).toMatchObject({ title: "Unlink NU?", confirm: "Unlink school" });
    expect(
      affiliationAskingWords({ kind: "leave", linkId: "l", name: "IFC" }),
    ).toMatchObject({ title: "Leave IFC?", confirm: "Leave council" });
  });
});
