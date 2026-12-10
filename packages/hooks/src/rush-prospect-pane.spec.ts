import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { RUSH_CONTACT_KIND_LABELS, RUSH_CONTACT_KINDS } from "@repo/validation";
import type { RushStageView } from "./rush-pipeline";
import {
  RUSH_CONTACT_KIND_OPTIONS,
  rushProspectMoves,
  rushTodayKey,
} from "./rush-prospect-pane";

/** The pure parts web's prospect pane and the phone's prospect screen share. */

function stage(
  key: string,
  position: number,
  category: RushStageView["category"] = "met",
  hidden = false,
): RushStageView {
  return { id: key, key, label: key, category, position, hidden };
}

const STAGES = [
  stage("new", 0, "new"),
  stage("met", 1, "met"),
  stage("secret", 2, "met", true),
  stage("engaged", 3, "engaged"),
  stage("declined", 4, "closed"),
  stage("withdrew", 5, "closed"),
];

const base = {
  id: "p1",
  closed_reason: null,
  bid_state: "none",
  created_at: new Date(2026, 0, 1, 9).toISOString(),
} as const;

const ALL = { move: true };

function keys(stages: readonly RushStageView[]): string[] {
  return stages.map((s) => s.key);
}

describe("rushProspectMoves", () => {
  it("makes the next stage the main move and leaves it out of the others", () => {
    const { main, moves } = rushProspectMoves({
      candidate: { ...base, stage: "new" },
      stages: STAGES,
      access: ALL,
      writable: true,
      bidHasAction: false,
    });
    expect(main?.key).toBe("met");
    // No closed stage: an open prospect closes through Close prospect.
    expect(keys(moves)).toEqual(["engaged"]);
  });

  it("puts the next stage back with the others when the bid has the main button", () => {
    const { main, moves } = rushProspectMoves({
      candidate: { ...base, stage: "new" },
      stages: STAGES,
      access: ALL,
      writable: true,
      bidHasAction: true,
    });
    expect(main).toBeNull();
    expect(keys(moves)).toEqual(["met", "engaged"]);
  });

  it("moves a closed prospect between the closed stages and back", () => {
    const { main, moves } = rushProspectMoves({
      candidate: { ...base, stage: "declined" },
      stages: STAGES,
      access: ALL,
      writable: true,
      bidHasAction: false,
    });
    expect(main).toBeNull();
    expect(keys(moves)).toEqual(["new", "met", "engaged", "withdrew"]);
  });

  it("offers no move without rush:move", () => {
    expect(
      rushProspectMoves({
        candidate: { ...base, stage: "new" },
        stages: STAGES,
        access: { move: false },
        writable: true,
        bidHasAction: false,
      }),
    ).toEqual({ main: null, moves: [] });
  });

  it("keeps the main move but offers no others under a paid-write hold", () => {
    const { main, moves } = rushProspectMoves({
      candidate: { ...base, stage: "new" },
      stages: STAGES,
      access: ALL,
      writable: false,
      bidHasAction: false,
    });
    expect(main?.key).toBe("met");
    expect(moves).toEqual([]);
  });
});

describe("rushTodayKey and RUSH_CONTACT_KIND_OPTIONS", () => {
  it("is today on this device", () => {
    expect(rushTodayKey()).toBe(localIsoDate(new Date()));
  });

  it("offers every kind by its label, in order", () => {
    expect(RUSH_CONTACT_KIND_OPTIONS).toEqual(
      RUSH_CONTACT_KINDS.map((kind) => ({
        value: kind,
        label: RUSH_CONTACT_KIND_LABELS[kind],
      })),
    );
  });
});
