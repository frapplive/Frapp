import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ value: "tabs" as string }));
const router = vi.hoisted(() => ({
  dismissTo: vi.fn(),
  replace: vi.fn(),
  navigate: vi.fn(),
  push: vi.fn(),
}));

vi.mock("expo-router", () => ({
  Redirect: "Redirect",
  // A host element, so the specs read its props; its one child screen is
  // the channel's (`frapp/shell/stack.ts`).
  Stack: Object.assign(
    ({ children }: { children?: unknown }) => children ?? null,
    { Screen: "Stack.Screen" },
  ),
  Tabs: Object.assign(
    ({ children }: { children?: unknown }) => children ?? null,
    { Screen: "Tabs.Screen" },
  ),
  useRouter: () => router,
  usePathname: () => "/chat",
  useGlobalSearchParams: () => ({}),
}));
vi.mock("@/lib/auth-gate", () => ({ resolveAuthGate: () => gate.value }));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: "authenticated",
    chapterId: "chap-1",
    isChapterResolving: false,
  }),
}));
vi.mock("@/lib/current-pathname", () => ({
  useTrackCurrentPathname: () => undefined,
}));
vi.mock("@/frapp/shell/frapp-shell", () => ({ FrappShell: "FrappShell" }));
vi.mock("@/frapp/shell/status-marks", () => ({
  StatusLayer: "StatusLayer",
  StatusMarksProvider: ({ children }: { children?: unknown }) =>
    children ?? null,
}));
vi.mock("@/frapp/ui/provider", () => ({ FrappUi: "FrappUi" }));
vi.mock("@/frapp/ui/ask-host", () => ({ AskHost: "AskHost" }));
vi.mock("@/frapp/gate/app-gate", () => ({ AppGate: "AppGate" }));
vi.mock("@/frapp/root/frapp-error", () => ({
  FrappLayoutError: "FrappLayoutError",
  frappStackScreenLayout: () => null,
  frappTabScreenLayout: () => null,
}));
vi.mock("@/frapp/shell/whats-new-host", () => ({
  WhatsNewHost: "WhatsNewHost",
}));
vi.mock("@/frapp/shell/rating-host", () => ({ RatingHost: "RatingHost" }));
vi.mock("@/frapp/shell/pages-ahead", () => ({ PagesAhead: "PagesAhead" }));

import { Stack, Tabs } from "expo-router";
import {
  frappStackScreenLayout,
  frappTabScreenLayout,
} from "@/frapp/root/frapp-error";
import AppTabs from "@/app/(app)/(tabs)/_layout";
import { channelScreenOptions, swipeBackListeners } from "@/frapp/shell/stack";
import AppLayout, {
  ErrorBoundary,
  unstable_settings,
} from "@/app/(app)/_layout";

/**
 * The signed-in app's layout on the phone (`app/(app)/_layout.tsx`): the
 * shell, its gate and every screen's stack, behind the auth gate.
 */
describe("the phone's app layout", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    gate.value = "tabs";
  });
  afterEach(() => act(() => tree?.unmount()));
  const draw = () => {
    act(() => {
      tree = create(<AppLayout />);
    });
    return tree!;
  };

  it("draws nothing while the session is read", () => {
    gate.value = "hold";
    expect(draw().toJSON()).toBeNull();
  });

  it("sends a signed-out phone to sign-in", () => {
    gate.value = "sign-in";
    const redirect = draw().root.findByType("Redirect" as never);
    expect(redirect.props.href).toBe("/sign-in");
  });

  it("draws the shell for a member in a chapter", () => {
    const drawn = draw();
    expect(drawn.root.findAllByType("FrappShell" as never)).toHaveLength(1);
    // The provider is over the shell, so the bar reads the chapter's
    // colour and the layers draw over it.
    const provider = drawn.root.findByType("FrappUi" as never);
    expect(provider.findAllByType("FrappShell" as never)).toHaveLength(1);
    // The View as bar, and the status marks while no header draws them,
    // go over every layer, an open sheet's included (#6700).
    expect((provider.props.over as ReactElement).type as unknown).toBe(
      "StatusLayer",
    );
  });

  it("holds every screen behind the gate, inside the shell", () => {
    const drawn = draw();
    // The gate is inside the provider and the shell, so its own pages draw
    // in the chapter's colour under the toast and the status marks, and the stack
    // is inside the gate, so no screen mounts until it opens.
    const shell = drawn.root.findByType("FrappShell" as never);
    const appGate = shell.findByType("AppGate" as never);
    expect(appGate.findAllByType(Stack as never)).toHaveLength(1);
    // What's new opens by itself only once the gate is open, so it decides
    // nothing while the gate is still deciding (#6697).
    expect(appGate.findAllByType("WhatsNewHost" as never)).toHaveLength(1);
    expect(drawn.root.findAllByType("WhatsNewHost" as never)).toHaveLength(1);
    // The store's rating prompt waits inside it too (#9409).
    expect(appGate.findAllByType("RatingHost" as never)).toHaveLength(1);
    expect(drawn.root.findAllByType("RatingHost" as never)).toHaveLength(1);
    // And every page's list, loaded ahead of its tap (#9459).
    expect(appGate.findAllByType("PagesAhead" as never)).toHaveLength(1);
  });

  it("draws the new look's error in place of the layout when it throws (3H, #7693)", () => {
    const retry = vi.fn();
    const error = new Error("boom");
    act(() => {
      tree = create(<ErrorBoundary error={error} retry={retry} />);
    });
    const fallback = tree!.root.findByType("FrappLayoutError" as never);
    expect(fallback.props).toMatchObject({ error, retry });
  });

  it("puts each of the four tabs in the new look's own error boundary (3H, #7693)", () => {
    act(() => {
      tree = create(<AppTabs />);
    });
    const tabs = tree!.root.findByType(Tabs as never);
    expect(tabs.props.screenLayout).toBe(frappTabScreenLayout);
  });

  it("opens the stack on the tabs, so a link to a pushed screen has them under it", () => {
    expect(unstable_settings).toEqual({ anchor: "(tabs)" });
  });

  it("puts every pushed route in one stack that goes back by the platform's gesture", () => {
    const stack = draw().root.findByType(Stack as never);
    // Each pushed screen in the new look's own error boundary (3H, #7693).
    expect(stack.props.screenLayout).toBe(frappStackScreenLayout);
    // The click-to-content timer hears of a swipe back only from here (#9300).
    expect(stack.props.screenListeners).toBe(swipeBackListeners);
    expect(stack.props.screenOptions).toMatchObject({
      headerShown: false,
      gestureEnabled: true,
    });
    // A channel's own options: the swipe's has no slide with reduced motion.
    const [channel, resources] = stack.findAllByType("Stack.Screen" as never);
    expect(channel!.props.name).toBe("channel");
    expect(channel!.props.options).toBe(channelScreenOptions);
    // Resources' places are told apart by their folder, so a step of the
    // path pops back to its screen (3C3, #7295).
    expect(resources!.props.name).toBe("resources");
    const id = resources!.props.getId as (route: {
      params?: Record<string, unknown>;
    }) => string;
    expect(id({ params: { folder: "f1" } })).toBe("f1");
    expect(id({ params: {} })).toBe("top");
  });
});
