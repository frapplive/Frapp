import { describe, expect, it } from "vitest";
import type { BlockState } from "./blocks";
import { pinnedByName } from "./pins";
import { normalizeRow } from "./types";

/** "Pinned by" in the pinned list (#7220; `pinned_by` since #7193). */
const blocks = (
  status: BlockState["status"],
  blocked: string[] = [],
  unblocked: string[] = [],
) => ({ status, ids: new Set(blocked), unblocked: new Set(unblocked) });
const names: Record<string, string> = { jordan: "Jordan" };
const nameFor = (id: string) => names[id] ?? null;

const pinned = (pinnedBy: string | null | undefined) =>
  normalizeRow({
    id: "m1",
    channel_id: "c1",
    sender_id: "riley",
    content: "rides at 6",
    created_at: "2026-11-22T12:00:00.000Z",
    is_pinned: true,
    pinned_at: "2026-11-23T08:00:00.000Z",
    ...(pinnedBy === undefined ? {} : { pinned_by: pinnedBy }),
  });

describe("normalizeRow keeps who pinned a message", () => {
  it("maps pinned_by, and reads a row from before the field as nobody", () => {
    expect(pinned("jordan").pinned_by).toBe("jordan");
    expect(pinned(null).pinned_by).toBeNull();
    expect(pinned(undefined).pinned_by).toBeNull();
  });
});

describe("pinnedByName", () => {
  it("names the pinner from the roster, and the viewer as you", () => {
    expect(pinnedByName(pinned("jordan"), "me", blocks("ready"), nameFor)).toBe(
      "Jordan",
    );
    expect(pinnedByName(pinned("me"), "me", blocks("ready"), nameFor)).toBe(
      "you",
    );
  });

  it("names no one for a pin from before pinners were kept, or a name the roster lacks", () => {
    expect(
      pinnedByName(pinned(null), "me", blocks("ready"), nameFor),
    ).toBeNull();
    expect(
      pinnedByName(pinned("stranger"), "me", blocks("ready"), nameFor),
    ).toBeNull();
  });

  it("never names a pinner the viewer blocked, even on a raw echo", () => {
    expect(
      pinnedByName(
        pinned("jordan"),
        "me",
        blocks("ready", ["jordan"]),
        nameFor,
      ),
    ).toBeNull();
  });

  it("names someone only once the block list can vouch for them", () => {
    expect(
      pinnedByName(pinned("jordan"), "me", blocks("loading"), nameFor),
    ).toBeNull();
    expect(
      pinnedByName(
        pinned("jordan"),
        "me",
        blocks("unavailable", [], ["jordan"]),
        nameFor,
      ),
    ).toBe("Jordan");
  });

  it("names no one on a message that isn't pinned", () => {
    expect(
      pinnedByName(
        { is_pinned: false, pinned_by: "jordan" },
        "me",
        blocks("ready"),
        nameFor,
      ),
    ).toBeNull();
  });
});
