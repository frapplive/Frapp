// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useOverrideOverlay, usePermissionOverlay } from "./permission-overlay";

/** Saves that settle when told to. */
function saves() {
  const waiting: { settle: () => void; refuse: (error: unknown) => void }[] =
    [];
  const save = vi.fn(
    () =>
      new Promise<void>((settle, refuse) => waiting.push({ settle, refuse })),
  );
  return { save, waiting };
}

const held = (...permissions: string[]) => ({
  id: "role-1",
  name: "Social chair",
  permissions,
});

describe("usePermissionOverlay", () => {
  function open() {
    const { save, waiting } = saves();
    const onError = vi.fn();
    const { result } = renderHook(() => usePermissionOverlay(save, onError));
    const flip = (holder: ReturnType<typeof held>, name: string, on: boolean) =>
      act(() => void result.current.toggle(holder, name, !on));
    return { result, save, waiting, onError, flip };
  }

  it("shows a flip at once, and starts the next one from it", () => {
    const { result, save, flip } = open();
    const role = held("a");
    flip(role, "b", true);
    expect(result.current.permissionsOf(role)).toEqual(["a", "b"]);
    flip(role, "c", true);
    expect(save).toHaveBeenLastCalledWith(role, ["a", "b", "c"]);
  });

  it("reads the server's copy once saved, whoever changed it since", async () => {
    const { result, save, waiting, flip } = open();
    flip(held("a"), "b", true);
    waiting[0]!.settle();
    // Taken away since: by a move through a tier, or by another officer.
    const now = held("a");
    await waitFor(() =>
      expect(result.current.permissionsOf(now)).toEqual(["a"]),
    );
    flip(now, "c", true);
    expect(save).toHaveBeenLastCalledWith(now, ["a", "c"]);
  });

  it("keeps a later flip on screen when an earlier one settles", async () => {
    const { result, waiting, flip } = open();
    const role = held("a");
    flip(role, "b", true);
    flip(role, "b", false);
    await act(async () => waiting[0]!.settle());
    // The first save's refetch, with the second still out.
    expect(result.current.permissionsOf(held("a", "b"))).toEqual(["a"]);
  });

  it("goes back and says so when a save is refused", async () => {
    const { result, waiting, onError, flip } = open();
    const role = held("a");
    flip(role, "b", true);
    waiting[0]!.refuse("no");
    await waitFor(() =>
      expect(result.current.permissionsOf(role)).toEqual(["a"]),
    );
    expect(onError).toHaveBeenCalledWith(role, "no", "b");
  });
});

describe("useOverrideOverlay", () => {
  it("shows a pick until it is saved, then the role's own answer", async () => {
    const { save, waiting } = saves();
    const role = (overrides: Record<string, boolean>) => ({
      id: "role-1",
      permission_overrides: overrides,
    });
    const { result, rerender } = renderHook(
      ({ now }) => useOverrideOverlay(now, save, vi.fn()),
      { initialProps: { now: role({}) } },
    );
    act(() => void result.current.set("x", true));
    expect(result.current.overrideOf("x")).toBe(true);
    rerender({ now: role({ x: true }) });
    waiting[0]!.settle();
    await waitFor(() => expect(result.current.pending).toBeNull());
    // Off outside the tiers takes the override away.
    rerender({ now: role({}) });
    await waitFor(() => expect(result.current.overrideOf("x")).toBeNull());
  });
});
