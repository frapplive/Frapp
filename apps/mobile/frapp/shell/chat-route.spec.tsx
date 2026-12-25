import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({
  /** The channel's code has been run. */
  channel: false,
  idle: new Map<number, () => void>(),
}));

vi.mock("./chat-tab", () => ({ ChatTab: () => null }));
vi.mock("@/app/(app)/channel", () => {
  seen.channel = true;
  return { default: () => null };
});

import NewFrappChat from "@/app/(app)/(tabs)/chat";

/** Chat's route (#6447), and the channel it gets ready (#9184). */
describe("the new Frapp's chat route", () => {
  let tree: ReactTestRenderer;
  const open = () =>
    act(() => {
      tree = create(<NewFrappChat />);
    });

  beforeEach(() => {
    seen.idle.clear();
    vi.stubGlobal("requestIdleCallback", (run: () => void) => {
      seen.idle.set(1, run);
      return 1;
    });
    vi.stubGlobal("cancelIdleCallback", (id: number) => seen.idle.delete(id));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves the channel alone when Chat is gone before the phone is idle", () => {
    open();
    act(() => tree.unmount());
    expect(seen.idle.size).toBe(0);
  });

  it("runs the channel's code once the phone is idle, not as Chat is drawn", async () => {
    open();
    expect(seen.channel).toBe(false);
    seen.idle.get(1)?.();
    await vi.waitFor(() => expect(seen.channel).toBe(true));
    act(() => tree.unmount());
  });
});
