import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const startThread = vi.fn();
  const openThread = vi.fn();
  return { startThread, openThread, threads: { startThread, openThread } };
});

vi.mock("@repo/hooks", () => ({
  useActiveChapterId: () => "chapter-1",
  useAskThreads: () => state.threads,
}));
vi.mock("../ask/ask-host", () => ({ useAskHost: () => ({ access: "yes" }) }));

import {
  ShellPanelProvider,
  useShellPanel,
  useShellPanelView,
} from "./shell-panel";

const row = (id: string) => ({
  key: `key-${id}`,
  conversationId: id,
  title: "when is formal",
});

const draw = () => {
  const { result } = renderHook(
    () => ({ panel: useShellPanel()!, view: useShellPanelView() }),
    { wrapper: ShellPanelProvider },
  );
  return {
    view: () => result.current.view,
    go: (
      act_: (panel: NonNullable<ReturnType<typeof useShellPanel>>) => void,
    ) => act(() => act_(result.current.panel)),
  };
};

/**
 * Which view the one panel shows (#8548). What closes it from outside (a
 * page move, another chapter, access) is `frapp-shell.spec.tsx`'s.
 */
describe("the shell's panel", () => {
  beforeEach(() => {
    state.startThread.mockReset().mockReturnValue("key-new");
    state.openThread
      .mockReset()
      .mockImplementation(({ key }: { key: string }) => key);
  });

  it("starts closed, and starts a thread with what it was given", () => {
    const { view, go } = draw();
    expect(view()).toBeNull();
    go((panel) => panel.startThread({ words: "banquet" }));
    expect(state.startThread).toHaveBeenCalledWith({ words: "banquet" });
    expect(view()).toEqual({ kind: "thread", key: "key-new" });
    go((panel) => panel.close());
    expect(view()).toBeNull();
  });

  it("only shows a thread that is already the one here, so its turns aren't read again", () => {
    const { view, go } = draw();
    go((panel) => panel.openThread(row("c1")));
    expect(state.openThread).toHaveBeenCalledTimes(1);
    go((panel) => panel.openThread(row("c1")));
    expect(state.openThread).toHaveBeenCalledTimes(1);
    go((panel) => panel.openAllThreads());
    expect(view()).toEqual({ kind: "threads", from: "key-c1" });
    go((panel) => panel.openThread(row("c1")));
    expect(state.openThread).toHaveBeenCalledTimes(1);
    expect(view()).toEqual({ kind: "thread", key: "key-c1" });
  });

  it("goes back from All threads to the thread it was opened from", () => {
    const { view, go } = draw();
    go((panel) => panel.openThread(row("c1")));
    go((panel) => panel.openAllThreads());
    go((panel) => panel.backToThread());
    expect(view()).toEqual({ kind: "thread", key: "key-c1" });
  });

  it("goes back to a new thread once the one it came from is deleted", () => {
    const { view, go } = draw();
    go((panel) => panel.openThread(row("c1")));
    go((panel) => panel.openAllThreads());
    go((panel) => panel.threadDeleted("key-c2"));
    expect(view()).toEqual({ kind: "threads", from: "key-c1" });
    go((panel) => panel.threadDeleted("key-c1"));
    expect(view()).toEqual({ kind: "threads", from: "key-new" });
  });
});
