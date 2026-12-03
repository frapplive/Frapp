import { describe, expect, it } from "vitest";
import {
  JUMP_MAX_OLDER_PAGES,
  newJumpSeek,
  nextJumpMove,
  type JumpSeek,
} from "./jump";

const base = {
  loading: false,
  drawn: false,
  held: false,
  deleted: false,
  loadError: false,
  hasOlder: true,
  olderError: false,
  seek: newJumpSeek(),
};
const caughtUp = (seek: Partial<JumpSeek> = {}): JumpSeek => ({
  pages: 0,
  caughtUp: true,
  forwardFailed: false,
  ...seek,
});

describe("nextJumpMove", () => {
  it("waits for the conversation's first page", () => {
    expect(nextJumpMove({ ...base, loading: true })).toEqual({
      kind: "wait",
      held: false,
    });
  });

  it("waits, and says so, while the block list holds the target", () => {
    expect(nextJumpMove({ ...base, held: true })).toEqual({
      kind: "wait",
      held: true,
    });
  });

  it("says a loaded target was deleted rather than paging for it", () => {
    expect(nextJumpMove({ ...base, deleted: true })).toEqual({
      kind: "stop",
      reason: "deleted",
    });
  });

  it("goes to a deleted message the timeline still draws for its thread", () => {
    expect(nextJumpMove({ ...base, deleted: true, drawn: true })).toEqual({
      kind: "scroll",
    });
  });

  it("scrolls to a target the timeline draws", () => {
    expect(nextJumpMove({ ...base, drawn: true })).toEqual({ kind: "scroll" });
  });

  it("says the conversation didn't load rather than that the message is gone", () => {
    expect(nextJumpMove({ ...base, loadError: true })).toEqual({
      kind: "stop",
      reason: "unloaded",
    });
  });

  it("reads forward first, once", () => {
    expect(nextJumpMove(base)).toEqual({ kind: "forward" });
    expect(nextJumpMove({ ...base, seek: caughtUp() })).toEqual({
      kind: "older",
    });
  });

  it("pages back up to the bound, then says it is further back", () => {
    expect(
      nextJumpMove({
        ...base,
        seek: caughtUp({ pages: JUMP_MAX_OLDER_PAGES - 1 }),
      }),
    ).toEqual({ kind: "older" });
    expect(
      nextJumpMove({
        ...base,
        seek: caughtUp({ pages: JUMP_MAX_OLDER_PAGES }),
      }),
    ).toEqual({ kind: "stop", reason: "far" });
  });

  it("says the message isn't here once history ran out without it", () => {
    expect(
      nextJumpMove({ ...base, hasOlder: false, seek: caughtUp({ pages: 3 }) }),
    ).toEqual({ kind: "stop", reason: "missing" });
  });

  it("keeps trying past an older page that failed before this jump", () => {
    expect(
      nextJumpMove({ ...base, olderError: true, seek: caughtUp() }),
    ).toEqual({ kind: "older" });
  });

  it("stops on a page this jump asked for that failed", () => {
    expect(
      nextJumpMove({ ...base, olderError: true, seek: caughtUp({ pages: 1 }) }),
    ).toEqual({ kind: "stop", reason: "error" });
  });

  it("never calls a message gone after a failed forward read", () => {
    expect(
      nextJumpMove({
        ...base,
        hasOlder: false,
        seek: caughtUp({ forwardFailed: true }),
      }),
    ).toEqual({ kind: "stop", reason: "error" });
  });
});
