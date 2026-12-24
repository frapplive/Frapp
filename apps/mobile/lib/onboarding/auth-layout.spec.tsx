/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { router, usePathname } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The `(auth)` layout's routing: the screens before the app (sign-in, the
 * Terms prompt, joining, founding, the chapter list, Welcome back) by what
 * the auth gate answers. Tested here because a spec under `app/`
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

import {
  forgetScans,
  peekScanReturn,
  returnToScan,
} from "@/frapp/council/kept-scan";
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
  vi.mocked(router.dismissTo).mockClear();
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

  // Unmounting drops the route and its params, and with them the invite someone
  // signs in on (#8621).
  it.each([
    ["/join", "join"],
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

  it.each(["/sign-in", "/join", "/terms", "/welcome"])(
    "lets a signed-out phone stand on %s",
    (path) => {
      expect(landing("sign-in", path)).toBeNull();
    },
  );

  it.each(["hold", "sign-in", "join", "terms", "welcome", "tabs"])(
    "lets a council's scan stand while the gate says %s (#8909)",
    (destination) => {
      expect(landing(destination, "/council-check-in")).toBeNull();
    },
  );

  it.each(["join", "terms", "tabs"])(
    "returns whoever signed in from a scan to it, before %s",
    (destination) => {
      returnToScan("/council-check-in?council=e1&t=code");
      mounts.count = 0;
      gate.destination = "sign-in";
      const tree = render("/sign-in");
      for (const next of ["hold", destination]) {
        expect(router.dismissTo).not.toHaveBeenCalled();
        gate.destination = next;
        act(() => tree.update(<AuthLayout />));
      }
      expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(
        "/council-check-in?council=e1&t=code",
      );
      // The scan is in the stack under sign-in, so the stack stays mounted.
      expect(mounts.count).toBe(1);
      expect(peekScanReturn()).not.toBeNull();
      vi.mocked(usePathname).mockReturnValue("/council-check-in");
      act(() => tree.update(<AuthLayout />));
      expect(peekScanReturn()).toBeNull();
      act(() => tree.unmount());
      forgetScans();
    },
  );

  it.each([
    ["/join", null],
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
    ["/sign-in", "/welcome"],
    ["/chapters", "/welcome"],
  ])("plays the welcome: %s goes to %s", (path, to) => {
    expect(landing("welcome", path)).toBe(to);
  });

  it.each([
    ["/join", null],
    ["/welcome", null],
    ["/found", null],
    ["/chapters", null],
    ["/welcome-back", null],
    ["/sign-in", "/chat"],
    ["/terms", "/chat"],
  ])("moves a member in a chapter from %s to %s", (path, to) => {
    expect(landing("tabs", path)).toBe(to);
  });
});
