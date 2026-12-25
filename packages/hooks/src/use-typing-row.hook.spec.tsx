import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import { useTypingRow } from "./use-typing-row";

const roster = vi.hoisted(() => ({
  names: {
    u1: "Jordan Ellis",
    u2: "Sam Rivera",
    u3: "Big Mike",
  } as Record<string, string>,
  nicknames: { u3: "Big Mike" } as Record<string, string>,
  caughtUp: [] as (readonly string[])[],
}));

vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    typistLabelFor: (id: string) => roster.names[id] ?? null,
    nicknameFor: (id: string) => roster.nicknames[id] ?? null,
    avatarFor: (id: string) => `https://faces.test/${id}.png`,
    avatarTintFor: () => ({ fill: "#000000", text: "#ffffff" }),
  }),
  useRosterCatchUp: (typists: readonly string[]) => {
    roster.caughtUp.push(typists);
  },
}));

const NO_BLOCKS: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

describe("useTypingRow", () => {
  beforeEach(() => {
    roster.caughtUp = [];
  });

  it("leaves out the viewer and anyone they blocked, before the roster is asked", () => {
    const blocks: BlockState = { ...NO_BLOCKS, ids: new Set(["u2"]) };
    const { result } = renderHook(() =>
      useTypingRow(["me", "u2", "u1"], blocks, "me", null),
    );
    expect(result.current.line?.spoken).toBe("Jordan Ellis is typing");
    expect(roster.caughtUp.at(-1)).toEqual(["u1"]);
  });

  it("keeps a nickname whole among first names", () => {
    const { result } = renderHook(() =>
      useTypingRow(["u3", "u2"], NO_BLOCKS, "me", null),
    );
    expect(result.current.line?.spoken).toBe("Big Mike and Sam are typing");
  });

  it("hands back the first two typists' faces", () => {
    const { result } = renderHook(() =>
      useTypingRow(["u1", "u2", "u3"], NO_BLOCKS, "me", null),
    );
    expect(result.current.faces.map((face) => [face.id, face.src])).toEqual([
      ["u1", "https://faces.test/u1.png"],
      ["u2", "https://faces.test/u2.png"],
    ]);
  });

  it("is empty while nobody types", () => {
    const { result } = renderHook(() =>
      useTypingRow([], NO_BLOCKS, "me", null),
    );
    expect(result.current).toEqual({ line: null, faces: [] });
  });

  it("says who it draws, by the name it draws, and nobody once it is gone", () => {
    const told = vi.fn();
    const view = renderHook(
      (typing: string[]) => useTypingRow(typing, NO_BLOCKS, "me", told),
      { initialProps: ["me", "u1"] },
    );
    expect(told).toHaveBeenLastCalledWith([{ id: "u1", name: "Jordan Ellis" }]);
    view.rerender([]);
    expect(told).toHaveBeenLastCalledWith([]);
    view.rerender(["u2"]);
    expect(told).toHaveBeenLastCalledWith([{ id: "u2", name: "Sam Rivera" }]);
    view.unmount();
    expect(told).toHaveBeenLastCalledWith([]);
  });
});
