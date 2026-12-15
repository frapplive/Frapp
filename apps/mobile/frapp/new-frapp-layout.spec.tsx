import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  value: { isPending: true, data: undefined } as {
    isPending: boolean;
    data?: { allowed: boolean; on: boolean };
  },
}));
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
}));
vi.mock("@/frapp/shell/tab-bar", () => ({ ShellTabBar: "ShellTabBar" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: () => read.value }));
/** The phone's memory of the look (#8023). */
const memory = vi.hoisted(() => ({ remembered: false as boolean | null }));
vi.mock("@/frapp/onboarding/join/new-frapp-memory", async () => ({
  phoneNewFrappOf: (
    await vi.importActual<
      typeof import("@/frapp/onboarding/join/new-frapp-memory")
    >("@/frapp/onboarding/join/new-frapp-memory")
  ).phoneNewFrappOf,
  useNewFrappMemory: () => ({ remembered: memory.remembered, latched: false }),
  useRememberPreviewAnswer: () => undefined,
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
vi.mock("@/frapp/fonts", () => ({
  FrappFonts: ({ children }: { children?: unknown }) => children ?? null,
}));
vi.mock("@/frapp/shell/loading-screen", () => ({
  LoadingScreen: "LoadingScreen",
}));
vi.mock("@/frapp/root/frapp-error", () => ({
  FrappLayoutError: "FrappLayoutError",
  frappStackScreenLayout: () => null,
  frappTabScreenLayout: () => null,
}));
vi.mock("@/frapp/shell/whats-new-host", () => ({
  WhatsNewHost: "WhatsNewHost",
}));
vi.mock("@/frapp/shell/new-frapp-notice", () => ({
  NewFrappNotice: "NewFrappNotice",
}));

import { Stack, Tabs } from "expo-router";
import {
  frappStackScreenLayout,
  frappTabScreenLayout,
} from "@/frapp/root/frapp-error";
import NewFrappTabs from "@/app/(app)/(frapp)/x/(tabs)/_layout";
import { channelScreenOptions } from "@/frapp/shell/stack";
import NewFrappLayout, {
  ErrorBoundary,
  unstable_settings,
} from "@/app/(app)/(frapp)/x/_layout";

/**
 * The phone's new-app routes (#6443): only an account whose switch is on
 * stays in them. Anyone else who reaches `/x/...` (a link, a stale state, a
 * switch turned off elsewhere, a read that failed) goes to today's app.
 */
describe("the new Frapp's route guard on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    memory.remembered = false;
  });
  afterEach(() => act(() => tree?.unmount()));
  const draw = () => {
    act(() => {
      tree = create(<NewFrappLayout />);
    });
    return tree!;
  };

  it("draws the shell from the phone's memory before the switch answers, offline too (#8023)", () => {
    memory.remembered = true;
    read.value = { isPending: true };
    expect(draw().root.findAllByType("FrappShell" as never)).toHaveLength(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("stays on a failed read when the phone remembers the new look (#8023)", () => {
    memory.remembered = true;
    read.value = { isPending: false, data: undefined };
    expect(draw().root.findAllByType("FrappShell" as never)).toHaveLength(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("the account's answer of the previous look sends it back, whatever the phone remembers (#8023)", () => {
    memory.remembered = true;
    read.value = { isPending: false, data: { allowed: true, on: false } };
    draw();
    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("draws the still shape of a screen, and goes nowhere, while the switch is read (3H, #7693)", () => {
    read.value = { isPending: true };
    const drawn = draw();
    const provider = drawn.root.findByType("FrappUi" as never);
    expect(provider.findAllByType("LoadingScreen" as never)).toHaveLength(1);
    expect(drawn.root.findAllByType("FrappShell" as never)).toHaveLength(0);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("draws the shell for an account whose switch is on", () => {
    read.value = { isPending: false, data: { allowed: true, on: true } };
    const drawn = draw();
    expect(drawn.root.findAllByType("FrappShell" as never)).toHaveLength(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
    // The provider is over the shell, so the tab bar reads the chapter's
    // colour and the layers draw over it.
    const provider = drawn.root.findByType("FrappUi" as never);
    expect(provider.findAllByType("FrappShell" as never)).toHaveLength(1);
    // The View as bar, and the status marks while no header draws them,
    // go over every layer, an open sheet's included (#6700).
    expect((provider.props.over as ReactElement).type as unknown).toBe(
      "StatusLayer",
    );
  });

  it("holds every new screen behind the gate, inside the shell", () => {
    read.value = { isPending: false, data: { allowed: true, on: true } };
    const drawn = draw();
    // The gate is inside the provider and the shell, so its own pages draw
    // in the chapter's colour under the toast and the status marks, and the stack
    // is inside the gate, so no screen mounts until it opens.
    const shell = drawn.root.findByType("FrappShell" as never);
    const gate = shell.findByType("AppGate" as never);
    expect(gate.findAllByType(Stack as never)).toHaveLength(1);
    // What's new opens by itself only once the gate is open, so it decides
    // nothing while the gate is still deciding (#6697).
    expect(gate.findAllByType("WhatsNewHost" as never)).toHaveLength(1);
    expect(drawn.root.findAllByType("WhatsNewHost" as never)).toHaveLength(1);
    // The first-time notice too (#6484), so every way in shows it.
    expect(gate.findAllByType("NewFrappNotice" as never)).toHaveLength(1);
    expect(drawn.root.findAllByType("NewFrappNotice" as never)).toHaveLength(1);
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
      tree = create(<NewFrappTabs />);
    });
    const tabs = tree!.root.findByType(Tabs as never);
    expect(tabs.props.screenLayout).toBe(frappTabScreenLayout);
  });

  it("opens the stack on the tabs, so a link to a pushed screen has them under it", () => {
    expect(unstable_settings).toEqual({ anchor: "(tabs)" });
  });

  it("puts every new route in one stack that goes back by the platform's gesture", () => {
    read.value = { isPending: false, data: { allowed: true, on: true } };
    const stack = draw().root.findByType(Stack as never);
    // Each pushed screen in the new look's own error boundary (3H, #7693).
    expect(stack.props.screenLayout).toBe(frappStackScreenLayout);
    expect(stack.props.screenOptions).toMatchObject({
      headerShown: false,
      gestureEnabled: true,
    });
    // A channel's own options: the launch jump lands with no slide (#7153).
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

  it.each([
    [
      "not on the allowlist",
      { isPending: false, data: { allowed: false, on: false } },
    ],
    ["switched off", { isPending: false, data: { allowed: true, on: false } }],
    ["a failed read", { isPending: false, data: undefined }],
  ])("sends %s down to today's app, drawing nothing", (_, state) => {
    read.value = state;
    const drawn = draw();
    expect(drawn.toJSON()).toBeNull();
    expect(router.dismissTo.mock.calls).toEqual([["/"]]);
    // Never `<Redirect>` or `replace`: either puts a second set of tabs over
    // the ones a link's anchor already put under this route.
    expect(drawn.root.findAllByType("Redirect" as never)).toHaveLength(0);
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("leaves when the switch goes off while its shell is open", () => {
    read.value = { isPending: false, data: { allowed: true, on: true } };
    draw();
    read.value = { isPending: false, data: { allowed: false, on: false } };
    act(() => tree!.update(<NewFrappLayout />));
    expect(tree!.toJSON()).toBeNull();
    expect(router.dismissTo.mock.calls).toEqual([["/"]]);
  });
});
