/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { usePathname } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The `(auth)` layout's routing: the screens before the app (sign-in, the
 * Terms prompt, joining, a bid, founding, the chapter list, Welcome back)
 * by what the auth gate answers. Tested here because a spec under `app/`
 * ships as a route module.
 */

const gate = vi.hoisted(() => ({ destination: "tabs" as string }));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.destination,
}));
const mounts = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/frapp/onboarding/join/join-layout", async () => {
  const { createElement, useEffect } = await import("react");
  return {
    JoinLayout: ({ covered = false }: { covered?: boolean }) => {
      useEffect(() => {
        mounts.count += 1;
      }, []);
      return createElement("JoinLayout", { covered });
    },
  };
});

import AuthLayout, { unstable_settings } from "@/app/(auth)/_layout";

function render(path: string): ReactTestRenderer {
  vi.mocked(usePathname).mockReturnValue(path);
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<AuthLayout />);
  });
  return tree;
}

/** Where the layout sends `path`, or `null` when it lets it stand. */
function landing(destination: string, path: string): unknown {
  gate.destination = destination;
  const tree = render(path);
  const redirect = tree.root.findAll(
    (node) => (node.type as unknown) === "Redirect",
  )[0];
  const href: unknown = redirect?.props.href ?? null;
  const stands = tree.root.findAll(
    (node) => (node.type as unknown) === "JoinLayout",
  ).length;
  act(() => tree.unmount());
  if (href === null) expect(stands).toBe(1);
  return href;
}

beforeEach(() => {
  gate.destination = "tabs";
});

describe("(auth) layout", () => {
  it("anchors on sign-in, so backing out of a deep link lands there", () => {
    expect(unstable_settings).toEqual({ anchor: "sign-in" });
  });

  it("covers the open screen while the gate is read", () => {
    gate.destination = "hold";
    const tree = render("/sign-in");
    expect(tree.toJSON()).toMatchObject({
      type: "JoinLayout",
      props: { covered: true },
    });
    act(() => tree.unmount());
  });

  // Unmounting drops the route and its params, so the bid was lost (#8621).
  it.each([
    ["/bid", "join"],
    ["/found", "join"],
    ["/chapters", "tabs"],
    ["/welcome-back", "tabs"],
  ])("keeps %s mounted through a sign-in on it", (path, answer) => {
    mounts.count = 0;
    gate.destination = "sign-in";
    const tree = render(path);
    for (const next of ["hold", answer]) {
      gate.destination = next;
      act(() => tree.update(<AuthLayout />));
    }
    expect(tree.toJSON()).toMatchObject({
      type: "JoinLayout",
      props: { covered: false },
    });
    expect(mounts.count).toBe(1);
    act(() => tree.unmount());
  });

  it.each(["/sign-in", "/join", "/bid", "/terms", "/welcome"])(
    "lets a signed-out phone stand on %s",
    (path) => {
      expect(landing("sign-in", path)).toBeNull();
    },
  );

  it.each([
    ["/join", null],
    ["/bid", null],
    ["/bid-confirm", null],
    ["/found", null],
    ["/chapters", null],
    ["/welcome-back", null],
    ["/welcome", "/join"],
    ["/terms", "/join"],
    ["/sign-in", "/join"],
  ])("sends a member with no chapter from %s to %s", (path, to) => {
    expect(landing("join", path)).toBe(to);
  });

  it.each([
    ["/terms", null],
    ["/found", null],
    ["/chapters", "/terms"],
    ["/join", "/terms"],
    ["/sign-in", "/terms"],
  ])("holds a member who owes the Terms: %s goes to %s", (path, to) => {
    expect(landing("terms", path)).toBe(to);
  });

  it.each([
    ["/join", null],
    ["/welcome", null],
    ["/bid", null],
    ["/sign-in", "/welcome"],
    ["/chapters", "/welcome"],
  ])("plays the welcome: %s goes to %s", (path, to) => {
    expect(landing("welcome", path)).toBe(to);
  });

  it.each([
    ["/join", null],
    ["/welcome", null],
    ["/bid", null],
    ["/found", null],
    ["/chapters", null],
    ["/welcome-back", null],
    ["/sign-in", "/chat"],
    ["/terms", "/chat"],
  ])("moves a member in a chapter from %s to %s", (path, to) => {
    expect(landing("tabs", path)).toBe(to);
  });
});
