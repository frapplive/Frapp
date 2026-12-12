/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingCheckIn,
  peekPendingCheckIn,
  rememberPendingCheckIn,
} from "@/lib/events/pending-check-in";

/**
 * A check-in link opened while signed out, across both gates (#4767): the
 * `(app)` gate keeps it on its way to sign-in, and the `(auth)` gate opens it
 * once signed in. Tested here because a spec under `app/` ships as a route
 * module.
 */

const gate = vi.hoisted(() => ({
  app: "sign-in" as string,
  auth: "tabs" as string,
  status: "unauthenticated" as string,
}));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.auth,
}));
vi.mock("@/lib/auth-gate", () => ({
  resolveAuthGate: () => gate.app,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: gate.status,
    chapterId: null,
    isChapterResolving: false,
  }),
}));
// Today's join for these: the new Frapp's joining has its own spec
// (`lib/onboarding/auth-layout.spec.tsx`).
vi.mock("@/frapp/onboarding/join/join-preview", () => ({
  useJoinPreview: () => "today",
}));
vi.mock("@/lib/current-pathname", () => ({
  useTrackCurrentPathname: () => undefined,
}));
vi.mock("@/components/new-frapp-row", () => ({
  useNewFrappLaunch: () => undefined,
}));
vi.mock("@/lib/theme", () => ({
  useFrappTheme: () => ({
    tokens: { color: { surface: { background: "#000" } } },
  }),
}));
vi.mock("@/components/route-error", () => ({
  AppErrorScreen: () => null,
  stackScreenLayout: undefined,
}));

import AppLayout from "@/app/(app)/_layout";
import AuthLayout from "@/app/(auth)/_layout";

function render(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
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
  gate.app = "sign-in";
  gate.auth = "tabs";
  gate.status = "unauthenticated";
  vi.mocked(usePathname).mockReturnValue("/");
  vi.mocked(useGlobalSearchParams).mockReturnValue({});
});

afterEach(() => {
  clearPendingCheckIn();
});

describe("a check-in link opened while signed out (#4767)", () => {
  it("is kept on the way to sign-in", () => {
    vi.mocked(usePathname).mockReturnValue("/check-in");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      event: "event-1",
      t: "tok-1",
    });
    const tree = render(<AppLayout />);
    expect(redirectTarget(tree)).toBe("/(auth)/sign-in");
    expect(peekPendingCheckIn()).toEqual({
      eventId: "event-1",
      token: "tok-1",
    });
    act(() => tree.unmount());
  });

  it("keeps nothing for another screen, or a check-in link with no code", () => {
    vi.mocked(usePathname).mockReturnValue("/event-details");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      event: "event-1",
      t: "tok-1",
    });
    let tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());

    vi.mocked(usePathname).mockReturnValue("/check-in");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ event: "event-1" });
    tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("is dropped when a signed-in member is signed out on the check-in", () => {
    vi.mocked(usePathname).mockReturnValue("/check-in");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      event: "event-1",
      t: "tok-1",
    });
    gate.app = "tabs";
    gate.status = "authenticated";
    const tree = render(<AppLayout />);
    gate.app = "sign-in";
    gate.status = "unauthenticated";
    act(() => tree.update(<AppLayout />));
    expect(redirectTarget(tree)).toBe("/(auth)/sign-in");
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("keeps the time it was first kept across the gate's renders", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" }, 0);
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" }, 10_000);
    expect(peekPendingCheckIn(15 * 60 * 1000 + 1)).toBeNull();
  });

  it("isn't opened from welcome, whose own finish goes home", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    vi.mocked(usePathname).mockReturnValue("/welcome");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/");
    act(() => tree.unmount());
  });

  // Marked as a link (#7412): only a link sends a signed-out member here,
  // so the check-in can hand off to the new Frapp's event page.
  it("opens once signed in, instead of home, marked as a link", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toEqual({
      pathname: "/check-in",
      params: { event: "event-1", t: "tok-1", from: "link" },
    });
    act(() => tree.unmount());
  });

  it("waits while the member still has join, Terms or welcome ahead", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    gate.auth = "welcome";
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/welcome");
    expect(peekPendingCheckIn()).not.toBeNull();
    act(() => tree.unmount());
  });

  it("lands on home with none kept", () => {
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/");
    act(() => tree.unmount());
  });
});
