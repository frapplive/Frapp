import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useInviteJoinsAs } from "./invite-draft";

/** What an invite's Joins as holds (#8315): one base role or none, and other roles. */
const EV = { id: "ev", name: "Everyone", label: "No role" };
const NM = { id: "nm", name: "New Member", label: "New Member" };
const AL = { id: "al", name: "Alumni", label: "Alumni" };
const SC = { id: "sc", name: "Social Chair", label: "Social Chair" };
const RC = { id: "rc", name: "Rush Chair", label: "Rush Chair" };
const roles = (defaultRole: string | undefined, everyone = true) => ({
  defaultRole,
  everyone: everyone ? EV : undefined,
  bases: [NM, AL],
  extras: [RC, SC],
});

describe("useInviteJoinsAs (#8315)", () => {
  it("starts on a base default as the base, with nothing ticked", () => {
    const { result } = renderHook(() => useInviteJoinsAs(roles("New Member")));
    expect(result.current.base).toBe("New Member");
    expect(result.current.primary).toBe("New Member");
    expect(result.current.extraRoles).toEqual([]);
    expect(result.current.summary).toBe("New Member");
  });

  it("starts on any other default as a tick, sent as the invite's role", () => {
    const { result } = renderHook(() =>
      useInviteJoinsAs(roles("Social Chair")),
    );
    expect(result.current.base).toBeNull();
    // As before #8315: the default role itself, Everyone added at redeem.
    expect(result.current.primary).toBe("Social Chair");
    expect(result.current.extraRoles).toEqual([]);
    expect(result.current.summary).toBe("Social Chair");
  });

  it("says No role with nothing picked", () => {
    const { result } = renderHook(() => useInviteJoinsAs(roles("Everyone")));
    expect(result.current.summary).toBe("No role");
    expect(result.current.primary).toBe("Everyone");
  });

  it("lists the ticks in the roles' order, after the base", () => {
    const { result } = renderHook(() => useInviteJoinsAs(roles("Alumni")));
    act(() => result.current.toggle("Social Chair", true));
    act(() => result.current.toggle("Rush Chair", true));
    expect(result.current.summary).toBe("Alumni, Rush Chair, Social Chair");
    expect(result.current.extraRoles).toEqual(["Rush Chair", "Social Chair"]);
    act(() => result.current.toggle("Rush Chair", false));
    expect(result.current.extraRoles).toEqual(["Social Chair"]);
  });

  it("with no base, sends the first tick as the role", () => {
    const { result } = renderHook(() =>
      useInviteJoinsAs(roles(undefined, false)),
    );
    act(() => result.current.toggle("Social Chair", true));
    act(() => result.current.toggle("Rush Chair", true));
    expect(result.current.primary).toBe("Rush Chair");
    expect(result.current.extraRoles).toEqual(["Social Chair"]);
  });

  it("fits a link only when it grants exactly these roles", () => {
    const { result } = renderHook(() => useInviteJoinsAs(roles("Alumni")));
    act(() => result.current.toggle("Social Chair", true));
    const fits = result.current.fits;
    expect(fits({ role: "Alumni", extraRoles: ["Social Chair"] })).toBe(true);
    expect(fits({ role: "Alumni", extraRoles: [] })).toBe(false);
    expect(
      fits({ role: "Alumni", extraRoles: ["Social Chair", "Rush Chair"] }),
    ).toBe(false);
    expect(fits({ role: "New Member", extraRoles: ["Social Chair"] })).toBe(
      false,
    );
  });

  it("fits a link made under Everyone that gives the same roles", () => {
    const { result } = renderHook(() => useInviteJoinsAs(roles("Everyone")));
    act(() => result.current.toggle("Social Chair", true));
    const fits = result.current.fits;
    expect(fits({ role: "Everyone", extraRoles: ["Social Chair"] })).toBe(true);
    expect(fits({ role: "Social Chair", extraRoles: [] })).toBe(true);
    expect(fits({ role: "Everyone", extraRoles: [] })).toBe(false);
  });

  it("has no role to send while the roles are still loading", () => {
    const { result } = renderHook(() =>
      useInviteJoinsAs({
        defaultRole: undefined,
        everyone: undefined,
        bases: [],
        extras: [],
      }),
    );
    expect(result.current.primary).toBeUndefined();
    expect(result.current.fits({ role: "Everyone", extraRoles: [] })).toBe(
      false,
    );
  });
});
