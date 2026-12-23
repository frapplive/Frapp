// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  chapter: { data: undefined, isError: false } as Record<string, unknown>,
  permissions: { data: undefined, isError: false } as Record<string, unknown>,
}));
vi.mock("./use-chapters", async (original) => ({
  ...(await original<object>()),
  useCurrentChapter: () => state.chapter,
}));
vi.mock("./use-user", async (original) => ({
  ...(await original<object>()),
  useMyPermissions: () => state.permissions,
}));

import { GateOpenProvider } from "./kept-gate";
import { KeptShellContextProvider, keptShellFrom } from "./kept-shell";
import { useShellLook } from "./shell-look";

const KEPT = keptShellFrom(
  (part) =>
    ({
      open: true,
      permissions: ["members:view"],
      chapter: {
        name: "Kept Chapter",
        kind: "chapter",
        enabled_modules: { events: false },
      },
    })[part as string],
  null,
);

const look = ({ gateOpen = true } = {}) =>
  renderHook(() => useShellLook(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <KeptShellContextProvider value={KEPT}>
        <GateOpenProvider value={gateOpen}>{children}</GateOpenProvider>
      </KeptShellContextProvider>
    ),
  }).result.current;

/** What the shell draws while the live answers are out (#8691). */
describe("useShellLook", () => {
  beforeEach(() => {
    state.chapter = { data: undefined, isError: false };
    state.permissions = { data: undefined, isError: false };
  });

  it("draws the kept chapter and places while the reads are out", () => {
    const { chapter, access, places } = look();
    expect(chapter?.name).toBe("Kept Chapter");
    expect(access.permissions).toEqual(["members:view"]);
    // The kept modules count too: a place switched off isn't drawn, then taken.
    expect(places).not.toContain("calendar");
    expect(places).toContain("directory");
  });

  it("draws the live answer once it lands", () => {
    state.chapter = { data: { name: "Live Chapter" }, isError: false };
    state.permissions = { data: { permissions: [] }, isError: false };
    const { chapter, access } = look();
    expect(chapter?.name).toBe("Live Chapter");
    expect(access.permissions).toEqual([]);
  });

  it("never covers a read that failed", () => {
    state.chapter = { data: undefined, isError: true };
    state.permissions = { data: undefined, isError: true };
    const { chapter, access } = look();
    expect(chapter).toBeUndefined();
    expect(access.permissions).toBeUndefined();
  });

  // The check itself failed: the gate says so and asks again, and a row that
  // went would move the ones under it.
  it("keeps the kept rows while the gate is still asking after a failure", () => {
    state.chapter = { data: undefined, isError: true };
    state.permissions = { data: undefined, isError: true };
    const { chapter, places } = look({ gateOpen: false });
    expect(chapter?.name).toBe("Kept Chapter");
    expect(places).toContain("directory");
  });
});
