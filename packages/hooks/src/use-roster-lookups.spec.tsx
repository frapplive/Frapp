/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useMovedIn } from "./use-moved-in";
import { useRosterLookups } from "./use-roster-lookups";

vi.mock("./use-members", () => {
  const names = {
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
    isPending: false,
    isError: false,
    nameFor: (id: string) => (id === "u2" ? "Maya Kim" : null),
  };
  return { useMemberDisplayNames: () => names };
});
const house = vi.hoisted(() => ({ asked: [] as boolean[], members: [{}] }));
vi.mock("./use-house", () => ({
  useHouse: ({ enabled }: { enabled: boolean }) => {
    house.asked.push(enabled);
    return { data: { members: house.members } };
  },
}));

describe("useRosterLookups", () => {
  it("says a sender the roster doesn't list left only once a Block proved it", () => {
    const { result } = renderHook(() => useRosterLookups());
    const { isMember } = result.current;
    expect(result.current.nameFor("u2")).toBe("Maya Kim");
    expect([isMember("u2"), isMember("u9")]).toEqual([true, null]);
    act(() => result.current.markDeparted("u9"));
    expect(result.current.isMember("u9")).toBe(false);
    expect(result.current.isMember("u2")).toBe(true);
  });
});

describe("useMovedIn", () => {
  it("reads the house for the default channel alone", () => {
    house.members = [
      {
        id: "u2",
        display_name: "Maya Kim",
        joined_at: new Date(Date.now() - 60_000).toISOString(),
      },
    ];
    const open = (isDefault: boolean) =>
      renderHook(() => useMovedIn(isDefault)).result.current;
    expect(open(true)?.map((each) => each.name)).toEqual(["Maya Kim"]);
    expect(open(false)).toBeUndefined();
    expect(house.asked).toEqual([true, false]);
  });
});
