import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useInviteJoinsAs } from "./invite-draft";
import { grantsSameRoles } from "./invite-role-choices";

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
  });
});

describe("grantsSameRoles (#8315)", () => {
  it("matches a link only when it gives exactly these roles", () => {
    const want = { role: "Alumni", extraRoles: ["Social Chair"] };
    expect(
      grantsSameRoles({ role: "Alumni", extraRoles: ["Social Chair"] }, want),
    ).toBe(true);
    expect(grantsSameRoles({ role: "Alumni", extraRoles: [] }, want)).toBe(
      false,
    );
    expect(
      grantsSameRoles(
        { role: "Alumni", extraRoles: ["Social Chair", "Rush Chair"] },
        want,
      ),
    ).toBe(false);
    expect(
      grantsSameRoles(
        { role: "New Member", extraRoles: ["Social Chair"] },
        want,
      ),
    ).toBe(false);
  });

  it("reads Everyone beside other roles as those roles alone", () => {
    const want = { role: "Social Chair", extraRoles: [] };
    expect(
      grantsSameRoles({ role: "Everyone", extraRoles: ["Social Chair"] }, want),
    ).toBe(true);
    expect(grantsSameRoles({ role: "Everyone", extraRoles: [] }, want)).toBe(
      false,
    );
  });
});
