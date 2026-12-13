import { describe, expect, it } from "vitest";
import { DEFAULT_POINT_WORDS as VOCABULARY_DEFAULTS } from "@repo/org-archetypes";
import {
  actActionLabel,
  actConfirmRefusalLine,
  actEventPointsInput,
  actEventPointsLine,
  actMissingLine,
  actNoteLine,
  actPointsAction,
  actPointsCopy,
  actPointsDoneLine,
  actPointsEdits,
  actPointsHeadline,
  actPointsTotalLine,
  actTaskFactLines,
  ACT_COPY,
} from "./act";
import { askSourceKindLabel } from "./ask";
import { askReadRows } from "./ask-steps";
import { describeEventTypeSets } from "./event-form-rows";
import {
  DEFAULT_POINT_WORDS,
  pointWord,
  pointsCountOf,
  pointsTitle,
} from "./point-words";
import { studyZoneRulesLine } from "./study-zone-shape";
import {
  EVENT_TYPE_DELETE_CONSEQUENCE,
  EVENT_TYPE_POINTS_INVALID,
  eventTypeDeleteConsequence,
  eventTypePointsInvalid,
} from "./type-menu";

/** A chapter that calls its points merits (#7551). */
const MERITS = { point: "merit", points: "merits" };

describe("the chapter's word for points (#7551)", () => {
  it("counts in it, singular for one either way", () => {
    expect(pointWord(1, MERITS)).toBe("merit");
    expect(pointWord(-1, MERITS)).toBe("merit");
    expect(pointWord(0, MERITS)).toBe("merits");
    expect(pointsCountOf(1, MERITS)).toBe("1 merit");
    expect(pointsCountOf(1200, MERITS)).toBe("1,200 merits");
    expect(pointsTitle(MERITS)).toBe("Merits");
  });

  it("defaults to points, the vocabulary's own default", () => {
    expect(DEFAULT_POINT_WORDS).toEqual({ point: "point", points: "points" });
    expect(DEFAULT_POINT_WORDS).toEqual(VOCABULARY_DEFAULTS);
    expect(pointsCountOf(2, DEFAULT_POINT_WORDS)).toBe("2 points");
    expect(pointsTitle(DEFAULT_POINT_WORDS)).toBe("Points");
  });

  it("words a points proposal in it", () => {
    expect(actPointsHeadline(5, 3, MERITS)).toBe("Give 5 merits to 3 members");
    expect(actPointsHeadline(-1, 1, MERITS)).toBe(
      "Take 1 merit away from 1 member",
    );
    expect(actPointsTotalLine(5, 3, MERITS)).toBe(
      "15 merits in all, in 3 separate changes.",
    );
    expect(actPointsAction(1, MERITS)).toBe("Give 1 merit");
    expect(actPointsDoneLine(-2, 4, 0, MERITS)).toBe(
      "Took 2 merits away from 4 members.",
    );
    expect(actEventPointsLine(0, false, MERITS)).toBe("No merits");
    expect(actEventPointsLine(1, true, MERITS)).toBe("1 merit each time");
    expect(actTaskFactLines({ point_reward: 1 }, null, MERITS)).toEqual([
      { kind: "points", text: "1 merit" },
    ]);
    expect(actPointsCopy(MERITS)).toMatchObject({
      card_points_title_give: "Give merits",
      field_amount: "Merits each",
      field_task_points: "Merits",
      points_label: "Merits for coming",
    });
  });

  it("refuses and explains in it", () => {
    expect(actEventPointsInput("lots", MERITS)).toEqual({
      ok: false,
      error: "Enter a whole number of merits from 0 to 100,000.",
    });
    expect(
      actPointsEdits({ amount: 5, reason: "x" }, "5", " ", MERITS),
    ).toEqual({
      ok: false,
      field: "reason",
      error: "Say what the merits are for.",
    });
    expect(actMissingLine("amount", MERITS)).toBe("Say how many merits.");
    expect(actMissingLine("title", MERITS)).toBe(ACT_COPY.missing.title);
    expect(actActionLabel("give_points", MERITS)).toBe(
      "Give or take away merits",
    );
    expect(actActionLabel("create_task", MERITS)).toBe("Create a task");
    expect(
      actConfirmRefusalLine("ai.suggestion.points.partial", MERITS),
    ).toMatch(/^Some members got their merits/);
    expect(actNoteLine({ type: "self_left_out" }, MERITS)).toBe(
      "You can't change your own merits, so you are left out.",
    );
  });

  it("keeps the default words where none are given, as legacy screens read them", () => {
    expect(actPointsHeadline(5, 1)).toBe("Give 5 points to 1 member");
    expect(actPointsAction(1)).toBe("Give 1 point");
    expect(ACT_COPY.field_amount).toBe("Points each");
    expect(ACT_COPY.points_label).toBe("Points for coming");
    expect(EVENT_TYPE_DELETE_CONSEQUENCE).toBe(
      "Its events keep their points and lose the type.",
    );
    expect(EVENT_TYPE_POINTS_INVALID).toBe(
      "Points must be a whole number of 0 or more.",
    );
  });

  it("names Ask's sources and what it read in it", () => {
    expect(askSourceKindLabel("points", MERITS)).toBe("Merits");
    expect(askSourceKindLabel("events", MERITS)).toBe("Events");
    expect(
      askReadRows(
        [
          {
            key: "call:1",
            kind: "points",
            label: "",
            state: "done",
            found: 1,
            names: [],
          },
        ],
        MERITS,
      ),
    ).toEqual([
      { kind: "points", title: "Merits", detail: "1 entry", failed: false },
    ]);
  });

  it("says an event type's points, a zone's rate and the type copy in it", () => {
    expect(
      describeEventTypeSets({ point_value: 1, is_mandatory: true }, MERITS),
    ).toBe("1 merit · Required");
    expect(
      describeEventTypeSets({ point_value: 0, is_mandatory: false }, MERITS),
    ).toBe("No merits");
    expect(
      studyZoneRulesLine(
        { points_per_interval: 1, minutes_per_point: 60 },
        MERITS,
      ),
    ).toBe("1 merit an hour");
    expect(eventTypeDeleteConsequence(MERITS)).toBe(
      "Its events keep their merits and lose the type.",
    );
    expect(eventTypePointsInvalid(MERITS)).toBe(
      "Merits must be a whole number of 0 or more.",
    );
  });
});
