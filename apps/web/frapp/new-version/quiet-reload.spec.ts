import { describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { createQuietReload } from "./quiet-reload";

function setUp(over: { busy?: () => boolean; served?: string | null } = {}) {
  let clock = 0;
  let tried: string | null = null;
  const state = { served: over.served === undefined ? "new" : over.served };
  const served = vi.fn(async () => state.served);
  const reload = vi.fn((version: string) => {
    tried = version;
  });
  const quiet = createQuietReload({
    running: "old",
    served,
    triedFor: () => tried,
    busy: over.busy ?? (() => false),
    now: () => clock,
    reload,
  });
  return {
    quiet,
    served,
    reload,
    state,
    setTried: (version: string) => {
      tried = version;
    },
    pass: (ms: number) => {
      clock += ms;
    },
  };
}

describe("createQuietReload", () => {
  it("loads the new version once the app has been hidden a while", async () => {
    const t = setUp();
    t.quiet.seen(false);
    t.pass(timing.awayHidden - 1);
    await t.quiet.tick();
    expect(t.served).not.toHaveBeenCalled();
    t.pass(1);
    await t.quiet.tick();
    expect(t.reload).toHaveBeenCalledExactlyOnceWith("new", timing.awayHidden);
    await t.quiet.tick();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it("loads it on a screen nobody has touched, and not on one in use", async () => {
    const t = setUp();
    t.pass(timing.awayStill - 1);
    t.quiet.touched();
    t.pass(timing.awayStill - 1);
    await t.quiet.tick();
    expect(t.served).not.toHaveBeenCalled();
    t.pass(1);
    await t.quiet.tick();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it("stays when the member came back while it was looking", async () => {
    const t = setUp();
    t.quiet.seen(false);
    t.pass(timing.awayHidden);
    const looking = t.quiet.tick();
    t.quiet.seen(true);
    await looking;
    expect(t.reload).not.toHaveBeenCalled();
  });

  it("looks again on the next tick when they had come back", async () => {
    const t = setUp();
    t.quiet.seen(false);
    t.pass(timing.awayHidden);
    const looking = t.quiet.tick();
    t.quiet.seen(true);
    await looking;
    t.quiet.seen(false);
    t.pass(timing.awayHidden);
    await t.quiet.tick();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it("waits while something would be lost, and asks only once it is safe to go", async () => {
    let busy = true;
    const t = setUp({ busy: () => busy });
    t.quiet.seen(false);
    t.pass(timing.awayHidden);
    await t.quiet.tick();
    expect(t.served).not.toHaveBeenCalled();
    busy = false;
    await t.quiet.tick();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it("does nothing on the version that is out, or when nobody can say", async () => {
    for (const served of ["old", null]) {
      const t = setUp({ served });
      t.quiet.seen(false);
      t.pass(timing.awayHidden);
      await t.quiet.tick();
      await t.quiet.tick();
      expect(t.served).toHaveBeenCalledTimes(1);
      t.pass(timing.newVersionLook);
      await t.quiet.tick();
      expect(t.served).toHaveBeenCalledTimes(2);
      expect(t.reload).not.toHaveBeenCalled();
    }
  });

  it("never reloads twice for one version, so it can't go round", async () => {
    const t = setUp();
    t.setTried("new");
    t.quiet.seen(false);
    t.pass(timing.awayHidden);
    await t.quiet.tick();
    expect(t.reload).not.toHaveBeenCalled();
  });
});
