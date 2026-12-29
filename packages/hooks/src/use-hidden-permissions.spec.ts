/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isPermissionHidden,
  useIsPermissionHidden,
} from "./use-hidden-permissions";

const h = vi.hoisted(() => ({
  heldOff: new Set<string>(),
  consent: { data: undefined as unknown },
  current: { data: undefined as unknown },
}));

vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (module: string) => h.heldOff.has(module),
}));

vi.mock("./use-ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai")>()),
  useAiConsent: () => h.consent,
}));

vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => h.current,
}));

beforeEach(() => {
  h.heldOff.clear();
  h.consent = { data: undefined };
  h.current = { data: undefined };
});

describe("isPermissionHidden (#4504)", () => {
  it("hides the AI switches until the server says it has AI", () => {
    expect(isPermissionHidden("ai:use", false)).toBe(true);
    expect(isPermissionHidden("ai:act", undefined)).toBe(true);
    expect(isPermissionHidden("ai:use", true)).toBe(false);
  });

  // A member's own AI app doesn't use Frapp's (#9371).
  it("shows Connect AI apps on a server without AI", () => {
    expect(isPermissionHidden("ai:connect", false)).toBe(false);
  });

  it("hides the Meetings switches while the module is held off for the beta", () => {
    h.heldOff.add("meetings");
    expect(isPermissionHidden("meetings:record", true)).toBe(true);
    expect(isPermissionHidden("meetings:view", true)).toBe(true);
  });

  it("shows the Meetings switches while the module is offered", () => {
    expect(isPermissionHidden("meetings:record", true)).toBe(false);
  });

  it("hides the retired permissions everywhere, AI or not (#5728)", () => {
    for (const permission of ["announcements:post", "alumni:post"]) {
      expect(isPermissionHidden(permission, true)).toBe(true);
      expect(isPermissionHidden(permission, false)).toBe(true);
    }
  });

  // #5933: a chapter is offered no council key; a council its own keys and
  // the chapter keys it shares, less recruitment under the `none` model.
  it("filters by the tenant's kind", () => {
    expect(isPermissionHidden("council:announce", true)).toBe(true);
    expect(
      isPermissionHidden("council:announce", true, { kind: "chapter" }),
    ).toBe(true);
    const ifc = {
      kind: "council" as const,
      recruitmentModel: "open_bidding" as const,
    };
    expect(isPermissionHidden("council:announce", true, ifc)).toBe(false);
    expect(isPermissionHidden("council:recruitment_view", true, ifc)).toBe(
      false,
    );
    expect(isPermissionHidden("roles:manage", true, ifc)).toBe(false);
    expect(isPermissionHidden("points:adjust", true, ifc)).toBe(true);
    const nphc = {
      kind: "council" as const,
      recruitmentModel: "none" as const,
    };
    expect(isPermissionHidden("council:recruitment_view", true, nphc)).toBe(
      true,
    );
    expect(isPermissionHidden("council:announce", true, nphc)).toBe(false);
  });

  it("leaves every other switch alone, whatever is held off", () => {
    h.heldOff.add("meetings");
    expect(isPermissionHidden("events:create", false)).toBe(false);
  });
});

describe("useIsPermissionHidden (#4504)", () => {
  it("hides the AI switches while the AI read has not answered", () => {
    const { result } = renderHook(() => useIsPermissionHidden());
    expect(result.current("ai:use")).toBe(true);
  });

  it("hides the AI switches on a server without AI", () => {
    h.consent = { data: null };
    const { result } = renderHook(() => useIsPermissionHidden());
    expect(result.current("ai:act")).toBe(true);
  });

  it("shows the AI switches once the server says it has AI", () => {
    h.consent = { data: { version: 1 } };
    const { result } = renderHook(() => useIsPermissionHidden());
    expect(result.current("ai:use")).toBe(false);
    expect(result.current("events:create")).toBe(false);
  });

  it("reads the open tenant's kind (#5933)", () => {
    h.consent = { data: { version: 1 } };
    h.current = { data: { kind: "council", recruitment_model: "none" } };
    const { result } = renderHook(() => useIsPermissionHidden());
    expect(result.current("points:adjust")).toBe(true);
    expect(result.current("council:announce")).toBe(false);
    expect(result.current("council:recruitment_view")).toBe(true);
  });
});
