import { describe, expect, it } from "vitest";
import {
  canReadCardRushCandidate,
  readLiveRushCandidate,
  rushCardBadgeLabel,
  type LiveRushCandidate,
} from "./rush-card";

/** The view the rush routes return. */
const VIEW = {
  id: "cand-1",
  chapter_id: "chapter-1",
  display_name: "Jordan Reyes",
  name_key: "jordan reyes",
  user_id: null,
  stage: "new",
  bid_status: "none",
  created_by: "user-a",
  created_at: "2026-11-04T18:00:00.000Z",
  viewer_has_voted: false,
};

function live(overrides: Partial<LiveRushCandidate> = {}): LiveRushCandidate {
  return {
    id: "cand-1",
    display_name: "Jordan Reyes",
    bid_state: "none",
    ...overrides,
  };
}

describe("readLiveRushCandidate", () => {
  it("reads what a card draws off the view", () => {
    expect(readLiveRushCandidate(VIEW)).toEqual(live());
    expect(readLiveRushCandidate({ ...VIEW, bid_status: "extended" })).toEqual(
      live({ bid_state: "extended" }),
    );
    // The full state when the API sends it: a join reads as extended in
    // `bid_status`, for shipped cards.
    expect(
      readLiveRushCandidate({
        ...VIEW,
        bid_status: "extended",
        bid_state: "accepted",
      }),
    ).toMatchObject({ bid_state: "accepted" });
  });

  it("is null before the read lands, after a 403 or 404, or for a shape it can't draw", () => {
    expect(readLiveRushCandidate(undefined)).toBe(null);
    expect(readLiveRushCandidate(null)).toBe(null);
    expect(readLiveRushCandidate({ ...VIEW, id: undefined })).toBe(null);
    expect(readLiveRushCandidate({ ...VIEW, display_name: 7 })).toBe(null);
  });

  it("reads anything but extended as no bid", () => {
    expect(
      readLiveRushCandidate({ ...VIEW, bid_status: "EXTENDED" })?.bid_state,
    ).toBe("none");
  });
});

const MEMBER_KEYS = ["members:view", "rush:view", "rush:bid"] as const;
const without = (key: string) => MEMBER_KEYS.filter((held) => held !== key);

describe("canReadCardRushCandidate", () => {
  it("asks only for a holder of members:view and rush:view, the viewer the route answers", () => {
    expect(canReadCardRushCandidate(MEMBER_KEYS)).toBe(true);
    expect(canReadCardRushCandidate(["*"])).toBe(true);
    expect(canReadCardRushCandidate(without("members:view"))).toBe(false);
    expect(canReadCardRushCandidate(without("rush:view"))).toBe(false);
  });

  it("asks while permissions are unknown, so a failed permissions read doesn't empty the card", () => {
    expect(canReadCardRushCandidate(undefined)).toBe(true);
  });
});

describe("rushCardBadgeLabel", () => {
  it.each([
    ["none", "Open"],
    ["extended", "Bid given"],
    ["accepted", "Joined"],
    ["declined", "Said no"],
  ] as const)("says %s as %s", (bid_state, label) => {
    expect(rushCardBadgeLabel(live({ bid_state }))).toBe(label);
  });
});
