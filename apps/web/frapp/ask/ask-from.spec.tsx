import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_COPY } from "@repo/validation";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  shell: true,
  startThread: vi.fn(),
}));

vi.mock("./ask-host", () => ({
  useAskHost: () => ({ access: state.access }),
}));
vi.mock("../shell/shell-panel", () => ({
  useShellPanel: () =>
    state.shell ? { startThread: state.startThread } : null,
}));

import { useAskAboutRow } from "./ask-from";

const row = (id: string | null = "e1") => {
  const entry = renderHook(() => useAskAboutRow("event", id)).result.current;
  return entry === "separator" ? null : entry;
};

/** Ask Frapp Intelligence on a record's own menu (#7997, #8548). */
describe("useAskAboutRow", () => {
  beforeEach(() => {
    state.access = "yes";
    state.shell = true;
    state.startThread.mockReset();
  });

  it("starts a new thread with the record as its first chip", () => {
    const entry = row();
    expect(entry).toMatchObject({ label: ASK_COPY.ask_here });
    act(() => entry?.onSelect?.());
    expect(state.startThread).toHaveBeenCalledWith({
      from: { kind: "event", id: "e1" },
    });
  });

  it("is no row for a member without it, while that isn't known, or with no record", () => {
    state.access = "no";
    expect(row()).toBeNull();
    state.access = "unknown";
    expect(row()).toBeNull();
    state.access = "yes";
    expect(row(null)).toBeNull();
    state.shell = false;
    expect(row()).toBeNull();
  });
});
