// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FOUNDING_SETUP_PACE,
  foundingSetupRowWords,
  foundingSetupRows,
  foundingSetupSettled,
  useFoundingSetup,
  type FoundingSetupFacts,
} from "./founding-setup";

const making: FoundingSetupFacts = {
  founder: "Rusty Cartwright",
  made: false,
  channels: null,
  link: "waiting",
};
const made: FoundingSetupFacts = { ...making, made: true };
const read: FoundingSetupFacts = {
  ...made,
  channels: ["general", "announcements", "alumni"],
};
const settled: FoundingSetupFacts = { ...read, link: "ready" };

const keys = (facts: FoundingSetupFacts) =>
  foundingSetupRows(facts).map((row) => `${row.key}:${row.state}`);

describe("foundingSetupRows", () => {
  it("starts with the founder alone, being made President", () => {
    expect(keys(making)).toEqual(["founder:doing"]);
  });

  it("ticks the founder once the chapter exists, and waits for its channels", () => {
    expect(keys(made)).toEqual(["founder:done"]);
  });

  it("lists the channels the chapter has, then the link still being made", () => {
    expect(keys(read)).toEqual([
      "founder:done",
      "channel:general:done",
      "channel:announcements:done",
      "channel:alumni:done",
      "link:doing",
    ]);
  });

  it("never draws the link's row before the channels, whichever answers first", () => {
    expect(keys({ ...made, link: "ready" })).toEqual(["founder:done"]);
  });

  it("ticks the link once it is made", () => {
    expect(keys(settled).at(-1)).toBe("link:done");
  });

  it("marks a link that couldn't be made, without dropping its row", () => {
    expect(keys({ ...read, link: "failed" }).at(-1)).toBe("link:missed");
  });

  it("gathers the channels after the third into one row", () => {
    const rows = foundingSetupRows({
      ...settled,
      channels: ["general", "announcements", "alumni", "rush", "social"],
    });
    expect(rows.map((row) => row.kind)).toEqual([
      "founder",
      "channel",
      "channel",
      "channel",
      "more",
      "link",
    ]);
    expect(rows[4]?.count).toBe(2);
  });

  it("keeps the founder and the link when the channels couldn't be read", () => {
    expect(keys({ ...settled, channels: [] })).toEqual([
      "founder:done",
      "link:done",
    ]);
  });
});

describe("foundingSetupRowWords", () => {
  const words = (facts: FoundingSetupFacts) =>
    foundingSetupRows(facts).map((row) => foundingSetupRowWords(row));

  it("names the founder with their title, and says the row's state aloud", () => {
    expect(words(making)).toEqual([
      {
        title: "Rusty Cartwright",
        meta: "President",
        spoken: "Rusty Cartwright, President, Setting up",
      },
    ]);
  });

  it("says You for a founder whose name isn't read yet", () => {
    expect(words({ ...making, founder: null })[0]?.title).toBe("You");
  });

  it("names each channel, the ones left out as a count, and the invite link", () => {
    const rows = words({
      ...settled,
      channels: ["general", "announcements", "alumni", "rush"],
    });
    expect(rows.map((row) => row.spoken)).toEqual([
      "Rusty Cartwright, President, Done",
      "general, Done",
      "announcements, Done",
      "alumni, Done",
      "and 1 more, Done",
      "Invite link, Done",
    ]);
    expect(words({ ...read, link: "failed" }).at(-1)?.spoken).toBe(
      "Invite link, Not ready yet",
    );
  });
});

describe("foundingSetupSettled", () => {
  it("is not settled while anything is still to answer", () => {
    expect(foundingSetupSettled(making)).toBe(false);
    expect(foundingSetupSettled(made)).toBe(false);
    expect(foundingSetupSettled(read)).toBe(false);
  });

  it("is settled once the link is made or has failed", () => {
    expect(foundingSetupSettled(settled)).toBe(true);
    expect(foundingSetupSettled({ ...read, link: "failed" })).toBe(true);
  });
});

describe("useFoundingSetup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const drawn = (rows: { key: string }[]) => rows.map((row) => row.key);
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  /** Each row's timer is set once the row before it has drawn. */
  const arrive = (rows: number) => {
    for (let row = 0; row < rows; row += 1) tick(FOUNDING_SETUP_PACE.between);
  };

  it("draws the rows one at a time, even when every answer is already in", () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useFoundingSetup(settled, onDone));
    expect(drawn(result.current)).toEqual(["founder"]);
    tick(FOUNDING_SETUP_PACE.between);
    expect(drawn(result.current)).toEqual(["founder", "channel:general"]);
    arrive(3);
    expect(drawn(result.current)).toHaveLength(5);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("moves on once the whole list has been drawn, settled and held", () => {
    const onDone = vi.fn();
    renderHook(() => useFoundingSetup(settled, onDone));
    arrive(4);
    tick(FOUNDING_SETUP_PACE.hold - 1);
    expect(onDone).not.toHaveBeenCalled();
    tick(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("stays while the chapter is being made, however long that takes", () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useFoundingSetup(making, onDone));
    tick(FOUNDING_SETUP_PACE.longest * 3);
    expect(drawn(result.current)).toEqual(["founder"]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("waits for a slow link, then holds its tick before moving on", () => {
    const onDone = vi.fn();
    const { rerender } = renderHook(
      ({ facts }) => useFoundingSetup(facts, onDone),
      { initialProps: { facts: read } },
    );
    arrive(4);
    tick(FOUNDING_SETUP_PACE.hold);
    expect(onDone).not.toHaveBeenCalled();
    rerender({ facts: settled });
    tick(FOUNDING_SETUP_PACE.hold);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("stops waiting on a read that never answers", () => {
    const onDone = vi.fn();
    renderHook(() => useFoundingSetup(made, onDone));
    tick(FOUNDING_SETUP_PACE.longest - 1);
    expect(onDone).not.toHaveBeenCalled();
    tick(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("moves on only once", () => {
    const onDone = vi.fn();
    renderHook(() => useFoundingSetup(settled, onDone));
    tick(FOUNDING_SETUP_PACE.longest * 2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
