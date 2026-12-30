/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingLink,
  peekPendingLink,
  rememberPendingLink,
} from "@/lib/links/pending-link";

/**
 * A link opened while signed out, across both gates (#4767, #6050): the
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
vi.mock("@/frapp/shell/frapp-shell", () => ({ FrappShell: "FrappShell" }));
vi.mock("@/frapp/shell/status-marks", () => ({
  StatusLayer: "StatusLayer",
  StatusMarksProvider: () => null,
}));
vi.mock("@/frapp/ui/provider", () => ({ FrappUi: "FrappUi" }));
vi.mock("@/frapp/ui/ask-host", () => ({ AskHost: "AskHost" }));
vi.mock("@/frapp/gate/app-gate", () => ({ AppGate: "AppGate" }));
vi.mock("@/frapp/shell/whats-new-host", () => ({
  WhatsNewHost: "WhatsNewHost",
}));
vi.mock("@/frapp/shell/pages-ahead", () => ({ PagesAhead: "PagesAhead" }));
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
  clearPendingLink();
});

const EVENT = "/event?id=event-1";

/** The `(app)` layout with this screen in front. */
function drawApp(
  pathname: string,
  params: Record<string, string> = {},
): ReactTestRenderer {
  vi.mocked(usePathname).mockReturnValue(pathname);
  vi.mocked(useGlobalSearchParams).mockReturnValue(params);
  return render(<AppLayout />);
}

describe("a link opened while signed out (#4767, #6050)", () => {
  it.each([
    ["an event", "/event", { id: "event-1" }, EVENT],
    ["a suggestion", "/suggestion", { id: "s1" }, "/suggestion?id=s1"],
    ["a tab", "/calendar", { day: "2026-12-12" }, "/calendar?day=2026-12-12"],
    ["a page with no record", "/whats-new", {}, "/whats-new"],
  ])("keeps %s on the way to sign-in", (_, pathname, params, kept) => {
    const tree = drawApp(pathname, params as Record<string, string>);
    expect(redirectTarget(tree)).toBe("/sign-in");
    expect(peekPendingLink()).toBe(kept);
    act(() => tree.unmount());
  });

  // A phone's first draw is at "/", before the redirect to Chat has landed. Kept
  // as a link, it opened the app twice over, and on the list (#8984).
  it.each(["/", "/chat"])(
    "keeps nothing for the app opened from its icon, at %s",
    (pathname) => {
      const tree = drawApp(pathname);
      expect(redirectTarget(tree)).toBe("/sign-in");
      expect(peekPendingLink()).toBeNull();
      act(() => tree.unmount());
    },
  );

  it("isn't replaced by sign-in, should this layout outlive the way there", () => {
    const tree = drawApp("/event", { id: "event-1" });
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    act(() => tree.update(<AppLayout />));
    expect(peekPendingLink()).toBe(EVENT);
    act(() => tree.unmount());
  });

  it("isn't replaced by a council's scan either, which keeps its own return", () => {
    const tree = drawApp("/event", { id: "event-1" });
    vi.mocked(usePathname).mockReturnValue("/council-check-in");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ council: "e-1" });
    act(() => tree.update(<AppLayout />));
    expect(peekPendingLink()).toBe(EVENT);
    act(() => tree.unmount());
  });

  it("leaves nothing of a signed-in member's for whoever signs in next", () => {
    gate.app = "tabs";
    gate.status = "authenticated";
    const tree = drawApp("/event", { id: "event-1" });
    rememberPendingLink("/suggestion?id=s1");
    gate.status = "unauthenticated";
    act(() => tree.update(<AppLayout />));
    gate.app = "sign-in";
    act(() => tree.update(<AppLayout />));
    expect(redirectTarget(tree)).toBe("/sign-in");
    expect(peekPendingLink()).toBeNull();
    // Another draw on the way out keeps the screen they were on no more.
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "event-2" });
    act(() => tree.update(<AppLayout />));
    expect(peekPendingLink()).toBeNull();
    act(() => tree.unmount());
  });

  it("is let go once it opens signed in", () => {
    rememberPendingLink(EVENT);
    gate.app = "tabs";
    gate.status = "authenticated";
    const tree = drawApp("/event", { id: "event-1" });
    expect(peekPendingLink()).toBeNull();
    act(() => tree.unmount());
  });

  it("is let go when Chat home lands carrying it, before any detour the gate takes", () => {
    rememberPendingLink(EVENT);
    gate.app = "tabs";
    gate.status = "authenticated";
    const tree = drawApp("/chat", { then: EVENT });
    expect(peekPendingLink()).toBeNull();
    act(() => tree.unmount());
  });

  it("is kept on a plain visit to Chat home, or to another page", () => {
    rememberPendingLink(EVENT);
    gate.app = "tabs";
    gate.status = "authenticated";
    for (const pathname of ["/chat", "/whats-new"]) {
      const tree = drawApp(pathname);
      expect(peekPendingLink()).toBe(EVENT);
      act(() => tree.unmount());
    }
  });

  it("isn't opened from welcome, whose own finish goes home", () => {
    rememberPendingLink(EVENT);
    vi.mocked(usePathname).mockReturnValue("/welcome");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBeNull();
    act(() => tree.unmount());
  });

  it("opens once signed in, instead of home, over Chat home", () => {
    rememberPendingLink(EVENT);
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    // Chat home carries the event and pushes it, so the tabs are under it
    // (`landInApp`, #8168).
    expect(redirectTarget(tree)).toBe(landingThenPath(EVENT));
    act(() => tree.unmount());
  });

  it("opens a tab straight", () => {
    rememberPendingLink("/calendar?day=2026-12-12");
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/calendar?day=2026-12-12");
    act(() => tree.unmount());
  });

  it("waits while the member still has join, Terms or welcome ahead", () => {
    rememberPendingLink(EVENT);
    gate.auth = "welcome";
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/welcome");
    expect(peekPendingLink()).not.toBeNull();
    act(() => tree.unmount());
  });

  it("lands on home with none kept", () => {
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    const tree = render(<AuthLayout />);
    expect(redirectTarget(tree)).toBe("/chat");
    act(() => tree.unmount());
  });
});
