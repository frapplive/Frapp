import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_COPY } from "@repo/validation";
import type { MenuEntry } from "../ui/menu";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  openAsk: vi.fn(),
}));

vi.mock("./ask-host", () => ({
  useAskHost: () => ({ access: state.access }),
}));
vi.mock("./ask-open", () => ({
  useOpenAsk: () => state.openAsk,
}));

import { beforeTheLine, useAskAboutRow } from "./ask-from";

describe("web useAskAboutRow and beforeTheLine (#8548)", () => {
  beforeEach(() => {
    state.access = "yes";
    state.openAsk.mockReset();
  });

  it("returns the Frapp Intelligence row with Wordmark and no icon for a member with FI", () => {
    const { result } = renderHook(() => useAskAboutRow());
    expect(result.current).not.toBeNull();
    const row = result.current as Exclude<MenuEntry, "separator">;
    expect(row.label).toBe(ASK_COPY.name);
    expect(row.icon).toBeUndefined();
    expect(row.labelNode).toBeTruthy();
    row.onSelect();
    expect(state.openAsk).toHaveBeenCalledTimes(1);
  });

  it("returns null when disabled (e.g. direct conversation) or without FI", () => {
    expect(renderHook(() => useAskAboutRow(false)).result.current).toBeNull();
    state.access = "no";
    expect(renderHook(() => useAskAboutRow(true)).result.current).toBeNull();
  });

  it("places the row last before the separator and deletes", () => {
    const { result } = renderHook(() => useAskAboutRow());
    const entries: MenuEntry[] = [
      { label: "Edit", icon: <span />, onSelect: vi.fn() },
      { label: "Copy link", icon: <span />, onSelect: vi.fn() },
      "separator",
      { label: "Delete", icon: <span />, danger: true, onSelect: vi.fn() },
    ];
    const placed = beforeTheLine(entries, result.current);
    expect(
      placed.map((entry) => (entry === "separator" ? "---" : entry.label)),
    ).toEqual(["Edit", "Copy link", ASK_COPY.name, "---", "Delete"]);
  });
});
