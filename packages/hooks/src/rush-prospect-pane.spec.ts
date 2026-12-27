import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { RUSH_CONTACT_KIND_LABELS, RUSH_CONTACT_KINDS } from "@repo/validation";
import { rushCandidateFixture } from "./rush-fixtures";
import { rushPipelineAccess } from "./rush-pipeline";
import {
  RUSH_CONTACT_KIND_OPTIONS,
  rushNewest,
  rushNoteDay,
  rushProspectGates,
  rushTodayKey,
} from "./rush-prospect-pane";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/** The pure parts web's prospect pane and the phone's prospect screen share. */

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

describe("rushProspectGates", () => {
  const MEMBER = rushPipelineAccess([
    "members:view",
    "rush:view",
    "rush:add",
    "rush:notes",
  ]);
  const gates = (
    over: Partial<RushPipelineCandidate> = {},
    { access = MEMBER, hold = null as string | null } = {},
  ) =>
    rushProspectGates({
      candidate: rushCandidateFixture(over),
      access,
      viewerId: "me",
      hold,
    });

  it("lets whoever works prospects log a contact and set a follow-up", () => {
    expect(gates()).toMatchObject({
      logContact: true,
      followUp: true,
      composer: true,
      holdLine: null,
    });
    const viewer = rushPipelineAccess(["members:view", "rush:view"]);
    expect(gates({}, { access: viewer })).toMatchObject({
      logContact: false,
      followUp: false,
      composer: false,
    });
  });

  it("never lets a member work themself as a prospect", () => {
    expect(gates({ user_id: "me" })).toMatchObject({
      logContact: false,
      followUp: false,
    });
  });

  it("leaves only notes once they joined or were closed", () => {
    for (const over of [
      { bid_state: "accepted" },
      { closed_reason: "no_response" },
    ] as const) {
      expect(gates(over)).toMatchObject({
        logContact: false,
        followUp: false,
        composer: true,
      });
    }
  });

  it("gives way to why it is held", () => {
    expect(gates({}, { hold: "Payment is past due." })).toMatchObject({
      logContact: false,
      followUp: false,
      composer: false,
      holdLine: "Payment is past due.",
    });
  });
});

describe("rushNewest", () => {
  const six = [1, 2, 3, 4, 5, 6];

  it("never hides only one", () => {
    expect(rushNewest(six, false, "first")).toEqual({
      items: six,
      showAll: null,
    });
  });

  it("keeps the newest five, whichever end they are at", () => {
    const seven = [...six, 7];
    expect(rushNewest(seven, false, "first").items).toEqual([1, 2, 3, 4, 5]);
    expect(rushNewest(seven, false, "last").items).toEqual([3, 4, 5, 6, 7]);
    expect(rushNewest(seven, false, "last").showAll).toBe("Show all 7");
    expect(rushNewest(seven, true, "last").items).toEqual(seven);
  });
});

describe("rushNoteDay", () => {
  it("says the day it was written, and that it was changed", () => {
    const created_at = new Date(2026, 0, 6, 12).toISOString();
    const updated_at = new Date(2026, 0, 7, 12).toISOString();
    expect(
      rushNoteDay({ created_at, updated_at: created_at }, "2026-01-20"),
    ).toBe("January 6");
    expect(rushNoteDay({ created_at, updated_at }, "2026-01-20")).toBe(
      "January 6, edited",
    );
  });
});
