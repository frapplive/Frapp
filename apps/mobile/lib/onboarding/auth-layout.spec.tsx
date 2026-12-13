/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The `(auth)` layout's routing for a member's invite to another chapter
 * (#4341), tested here because a spec under `app/` ships as a route module.
 */

const gate = vi.hoisted(() => ({
  destination: "tabs" as string,
  joinPreview: "today" as string,
  previewAsked: [] as boolean[],
}));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.destination,
}));
vi.mock("@/frapp/onboarding/join/join-preview", () => ({
  useJoinPreview: ({ enabled }: { enabled: boolean }) => {
    gate.previewAsked.push(enabled);
    return enabled ? gate.joinPreview : "today";
  },
}));

import AuthLayout from "@/app/(auth)/_layout";

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<AuthLayout />);
  });
  return tree;
}

function redirectTarget(tree: ReactTestRenderer): unknown {
  const found = tree.root.findAll(
    (node) => (node.type as unknown) === "Redirect",
  );
  return found[0]?.props.href ?? null;
}

beforeEach(() => {
  gate.destination = "tabs";
  gate.joinPreview = "today";
  gate.previewAsked = [];
  vi.mocked(usePathname).mockReturnValue("/");
  vi.mocked(useGlobalSearchParams).mockReturnValue({});
});

describe("(auth) layout and the second-chapter card (#4341)", () => {
  it("sends a member's invite link from /join to the card", () => {
    vi.mocked(usePathname).mockReturnValue("/join");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ token: "token-bbbb" });
    const tree = render();
    expect(redirectTarget(tree)).toEqual({
      pathname: "/join-another",
      params: { token: "token-bbbb" },
    });
    act(() => tree.unmount());
  });

  it("keeps a member on the card rather than bouncing them to the tabs", () => {
    vi.mocked(usePathname).mockReturnValue("/join-another");
    const tree = render();
    expect(redirectTarget(tree)).toBeNull();
    act(() => tree.unmount());
  });

  it("still bounces a member off s02 with no invite in the link", () => {
    vi.mocked(usePathname).mockReturnValue("/join");
    const tree = render();
    expect(redirectTarget(tree)).toBe("/");
    act(() => tree.unmount());
  });
});

/**
 * Joining in the new Frapp (Cutover 4.2, #6560): today's joining screens
 * hand a previewer to `/x/join` and `/x/welcome`, the invite kept, and the
 * new flow's own routes are let through whatever the gate says.
 */
describe("(auth) layout and the new Frapp's joining", () => {
  it("hands a previewer's invite link to the new join, the invite kept", () => {
    gate.destination = "sign-in";
    gate.joinPreview = "new";
    vi.mocked(usePathname).mockReturnValue("/join");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ token: "token-bbbb" });
    const tree = render();
    expect(redirectTarget(tree)).toBe("/x/join?token=token-bbbb");
    act(() => tree.unmount());
  });

  it("hands a previewer's welcome to the new welcome", () => {
    gate.destination = "welcome";
    gate.joinPreview = "new";
    vi.mocked(usePathname).mockReturnValue("/welcome");
    const tree = render();
    expect(redirectTarget(tree)).toBe("/x/welcome");
    act(() => tree.unmount());
  });

  it("draws nothing on today's join while the switch is read", () => {
    gate.joinPreview = "hold";
    vi.mocked(usePathname).mockReturnValue("/join");
    const tree = render();
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  });

  it("asks the switch only on today's joining screens", () => {
    vi.mocked(usePathname).mockReturnValue("/chapter-picker");
    const tree = render();
    expect(gate.previewAsked.every((asked) => !asked)).toBe(true);
    act(() => tree.unmount());
  });

  it.each([
    ["join", "/x/join"],
    ["welcome", "/x/join"],
    ["welcome", "/x/welcome"],
    ["tabs", "/x/welcome"],
    ["tabs", "/x/join"],
  ])(
    "lets the new flow stand when the gate says %s, on %s",
    (destination, path) => {
      gate.destination = destination;
      vi.mocked(usePathname).mockReturnValue(path);
      vi.mocked(useGlobalSearchParams).mockReturnValue({ token: "token-bbbb" });
      const tree = render();
      expect(redirectTarget(tree)).toBeNull();
      act(() => tree.unmount());
    },
  );
});

/**
 * Founding in the new Frapp (Cutover 4.4, #6562): `POST /v1/chapters/onboard`
 * flips the membership count to 1 under the founder, so `/x/found` is let
 * stand wherever today's `/create-chapter` is, and the new chapter list
 * wherever today's picker is.
 */
describe("(auth) layout and the new Frapp's founding", () => {
  it.each([
    ["join", "/x/found"],
    ["terms", "/x/found"],
    ["tabs", "/x/found"],
    ["join", "/x/chapters"],
    ["tabs", "/x/chapters"],
  ])("lets %s stand on %s", (destination, path) => {
    gate.destination = destination;
    vi.mocked(usePathname).mockReturnValue(path);
    const tree = render();
    expect(redirectTarget(tree)).toBeNull();
    act(() => tree.unmount());
  });

  it("still sends a member who owes the Terms off the chapter list", () => {
    gate.destination = "terms";
    vi.mocked(usePathname).mockReturnValue("/x/chapters");
    const tree = render();
    expect(redirectTarget(tree)).toBe("/terms");
    act(() => tree.unmount());
  });
});
