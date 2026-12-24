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
 * A check-in link opened while signed out, across both gates (#4767): it
 * arrives as its event with the code (`/event?id=…&t=…`, as the flip map
 * opens today's `/check-in`), the `(app)` gate keeps it on its way to
 * sign-in, and the `(auth)` gate opens its event once signed in. Tested here because a spec under `app/` ships as a route
 * module.
 */

const gate = vi.hoisted(() => ({
  app: "sign-in" as string,
  auth: "tabs" as string,
  status: "unauthenticated" as string,
}));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.auth,
  useChoosesChapter: () => false,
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
vi.mock("@/lib/current-pathname", () => ({
  useTrackCurrentPathname: () => undefined,
}));
vi.mock("@/frapp/start/start-layout", async () => {
  const { createElement } = await import("react");
  return {
    StartLayout: ({ to = null }: { to?: string | null }) =>
      to && createElement("Redirect", { href: to }),
  };
});
// The signed-in layout draws nothing here: these are the gates' specs.
vi.mock("@/frapp/fonts", () => ({ FrappFonts: () => null }));
vi.mock("@/frapp/shell/frapp-shell", () => ({ FrappShell: "FrappShell" }));
vi.mock("@/frapp/shell/status-marks", () => ({
  StatusLayer: "StatusLayer",
  StatusMarksProvider: "StatusMarksProvider",
}));
vi.mock("@/frapp/ui/provider", () => ({ FrappUi: "FrappUi" }));
vi.mock("@/frapp/ui/ask-host", () => ({ AskHost: "AskHost" }));
vi.mock("@/frapp/gate/app-gate", () => ({ AppGate: "AppGate" }));
vi.mock("@/frapp/shell/whats-new-host", () => ({
  WhatsNewHost: "WhatsNewHost",
}));
vi.mock("@/frapp/root/frapp-error", () => ({
  FrappLayoutError: "FrappLayoutError",
  frappStackScreenLayout: () => null,
}));

import AppLayout from "@/app/(app)/_layout";
import { landingThenPath } from "@/frapp/shell/land-in-app";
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
    vi.mocked(usePathname).mockReturnValue("/event");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      id: "event-1",
      t: "tok-1",
    });
    const tree = render(<AppLayout />);
    expect(redirectTarget(tree)).toBe("/sign-in");
    expect(peekPendingCheckIn()).toEqual({
      eventId: "event-1",
      token: "tok-1",
    });
    act(() => tree.unmount());
  });

  it("keeps nothing for another screen, or a check-in link with no code", () => {
    vi.mocked(usePathname).mockReturnValue("/task");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      id: "event-1",
      t: "tok-1",
    });
    let tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());

    vi.mocked(usePathname).mockReturnValue("/event");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "event-1" });
    tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("is dropped when a signed-in member is signed out on the check-in", () => {
    vi.mocked(usePathname).mockReturnValue("/event");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      id: "event-1",
      t: "tok-1",
    });
    gate.app = "tabs";
    gate.status = "authenticated";
    const tree = render(<AppLayout />);
    gate.app = "sign-in";
    gate.status = "unauthenticated";
    act(() => tree.update(<AppLayout />));
    expect(redirectTarget(tree)).toBe("/sign-in");
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("is let go once its event opens signed in", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    gate.app = "tabs";
    gate.status = "authenticated";
    vi.mocked(usePathname).mockReturnValue("/event");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "event-1" });
    const tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("is let go when Chat home lands carrying its event, before any detour the gate takes", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    gate.app = "tabs";
    gate.status = "authenticated";
    vi.mocked(usePathname).mockReturnValue("/chat");
    vi.mocked(useGlobalSearchParams).mockReturnValue({
      then: "/event?id=event-1",
    });
    const tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).toBeNull();
    act(() => tree.unmount());
  });

  it("is kept on a plain visit to Chat home", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    gate.app = "tabs";
    gate.status = "authenticated";
    vi.mocked(usePathname).mockReturnValue("/chat");
    const tree = render(<AppLayout />);
    expect(peekPendingCheckIn()).not.toBeNull();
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
    expect(redirectTarget(tree)).toBeNull();
    act(() => tree.unmount());
  });

  it("opens its event once signed in, instead of home, over Chat home", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok-1" });
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    // Chat home carries the event and pushes it, so the tabs are under it
    // (`landInApp`, #8168).
    expect(redirectTarget(tree)).toBe(landingThenPath("/event?id=event-1"));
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
    expect(redirectTarget(tree)).toBe("/chat");
    act(() => tree.unmount());
  });
});
