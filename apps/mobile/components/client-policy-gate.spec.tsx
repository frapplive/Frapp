/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  Text,
} from "react-native";
import * as Linking from "expo-linking";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { APP_MOVED_WORDS, STORE_LISTING_URLS } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import type { ClientPolicy } from "@/lib/client-policy";
import { flatStyle } from "@/test/flat-style";

const policy = vi.hoisted(() => ({
  current: {
    updateRequired: false,
    updateUrl: null,
    moved: false,
  } as ClientPolicy,
}));
vi.mock("@/lib/client-policy", () => ({
  useClientPolicy: () => policy.current,
}));

import { launchGate } from "@/lib/launch/launch-gate";
import { ClientPolicyGate, UPDATE_REQUIRED_COPY } from "./client-policy-gate";
import { OnboardingPrimaryButton } from "./onboarding/onboarding-primary-button";

/** The ripple a standalone onboarding primary draws. */
function primaryRipple(): unknown {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <FrappThemeProvider>
        <OnboardingPrimaryButton label="Continue" onPress={() => {}} />
      </FrappThemeProvider>,
    );
  });
  return renderer.root.findByType(Pressable).props.android_ripple;
}

function render(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <FrappThemeProvider>
        <ClientPolicyGate>
          <Text testID="app">the app</Text>
        </ClientPolicyGate>
      </FrappThemeProvider>,
    );
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) => [node.props.children].flat().join(""));
}

/**
 * The gate's View wrapping the app: the first host View above the app's own
 * Text that the gate blocks, past the overlay layer's own wrapper inside it
 * (`overlay-layer.tsx`).
 */
function appWrapper(renderer: ReactTestRenderer) {
  let node = renderer.root.findByProps({ testID: "app" }).parent!;
  while (node.props.pointerEvents === undefined) node = node.parent!;
  return node;
}

describe("ClientPolicyGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    policy.current = { updateRequired: false, updateUrl: null, moved: false };
  });

  it("renders the app untouched while the build is supported", () => {
    const renderer = render();
    expect(texts(renderer)).toEqual(["the app"]);
    expect(appWrapper(renderer).props.pointerEvents).toBe("auto");
    expect(appWrapper(renderer).props.accessibilityElementsHidden).toBe(false);
    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
  });

  it("covers the app, and takes it out of touch and screen readers, below the minimum", () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    const renderer = render();

    expect(texts(renderer)).toEqual([
      "the app",
      UPDATE_REQUIRED_COPY.title,
      UPDATE_REQUIRED_COPY.body,
      UPDATE_REQUIRED_COPY.cta,
    ]);
    const wrapper = appWrapper(renderer);
    expect(wrapper.props.pointerEvents).toBe("none");
    expect(wrapper.props.accessibilityElementsHidden).toBe(true);
    expect(wrapper.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(Keyboard.dismiss).toHaveBeenCalled();
  });

  it("says the chapter moved, with this phone's steps open, once the chapter moved", async () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://apps.apple.com/app/id6812025642",
      moved: true,
    };
    const renderer = render();
    // The test platform is iOS: its row is open and marked, the rest folded.
    expect(texts(renderer)).toEqual([
      "the app",
      APP_MOVED_WORDS.title,
      APP_MOVED_WORDS.line,
      "iPhone",
      APP_MOVED_WORDS.thisDevice,
      "1.",
      "Get Frapp from the App Store.",
      "App Store",
      "2.",
      "Sign in with the same email, Google or Apple account you used here.",
      "3.",
      "Delete Frapp Staging.",
      "Android",
      "Windows",
      "Mac",
      "Web",
    ]);
    expect(appWrapper(renderer).props.pointerEvents).toBe("none");
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      APP_MOVED_WORDS.title,
    );
    const appStore = renderer.root.findAll(
      (node) =>
        node.type === Pressable && node.props.accessibilityRole === "link",
    )[0]!;
    await act(async () => {
      await appStore.props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith(STORE_LISTING_URLS.ios);
  });

  it("unfolds another device on a press", () => {
    policy.current = { updateRequired: true, updateUrl: null, moved: true };
    const renderer = render();
    const fold = (name: string) =>
      renderer.root.find(
        (node) =>
          node.type === Pressable && node.props.accessibilityLabel === name,
      );
    expect(fold("Android").props.accessibilityState).toEqual({
      expanded: false,
    });
    act(() => {
      fold("Android").props.onPress();
    });
    expect(fold("Android").props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(texts(renderer)).toContain("Join the group");
    expect(texts(renderer)).not.toContain(UPDATE_REQUIRED_COPY.title);
  });

  it("holds Android's back button so the hidden navigator can't pop", () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    render();
    const [event, handler] = vi.mocked(BackHandler.addEventListener).mock
      .calls[0] as unknown as [string, () => boolean];
    expect(event).toBe("hardwareBackPress");
    expect(handler()).toBe(true);
  });

  it("opens the update link with the OS", async () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    const renderer = render();
    await act(async () => {
      renderer.root.findByType(Pressable).props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith("https://a.test/app");
    expect(texts(renderer)).not.toContain(UPDATE_REQUIRED_COPY.linkFailed);
  });

  it("says what to do when the link won't open", async () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    vi.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no handler"));
    const renderer = render();
    await act(async () => {
      renderer.root.findByType(Pressable).props.onPress();
    });
    expect(texts(renderer)).toContain(UPDATE_REQUIRED_COPY.linkFailed);
    // VoiceOver has no live regions, and focus stays on the button.
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      UPDATE_REQUIRED_COPY.linkFailed,
    );
  });

  it("leaves the link failure to the live region on Android, so TalkBack says it once", async () => {
    const os = vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
    onTestFinished(() => os.mockRestore());
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    vi.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no handler"));
    const renderer = render();
    await act(async () => {
      renderer.root.findByType(Pressable).props.onPress();
    });
    const failure = renderer.root
      .findAllByType(Text)
      .find((node) => node.props.children === UPDATE_REQUIRED_COPY.linkFailed);
    // The live region is what speaks it on Android, and the announcement
    // would say it a second time.
    expect(failure?.props.accessibilityLiveRegion).toBe("polite");
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalledWith(
      UPDATE_REQUIRED_COPY.linkFailed,
    );
  });

  it("presses as the onboarding primary: a ripple on Android, the held dim on iOS", () => {
    policy.current = {
      updateRequired: true,
      updateUrl: "https://a.test/app",
      moved: false,
    };
    const root = render().root;
    // The primary itself, not a copy of its paint (onboarding-primary-button
    // .spec pins how it looks and presses).
    expect(root.findByType(OnboardingPrimaryButton).props.label).toBe(
      UPDATE_REQUIRED_COPY.cta,
    );
    const button = root.findByType(Pressable);
    expect(button.props.android_ripple).toEqual(primaryRipple());
    expect(flatStyle(button.props.style, true).opacity).toBe(0.85);

    // Android shows the ripple instead, so the fill doesn't also dim.
    const os = vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
    onTestFinished(() => os.mockRestore());
    expect(flatStyle(button.props.style, true).opacity).toBeUndefined();
  });

  it("still blocks, with instructions instead of a button, when there is no link", () => {
    policy.current = { updateRequired: true, updateUrl: null, moved: false };
    const renderer = render();
    expect(renderer.root.findAllByType(Pressable)).toHaveLength(0);
    expect(texts(renderer)).toContain(UPDATE_REQUIRED_COPY.noLink);
  });
});

describe("ClientPolicyGate and the launch logo (#5449)", () => {
  it("lifts the logo at once when the update prompt shows, and not before", () => {
    const lift = vi.spyOn(launchGate, "lift").mockImplementation(() => {});
    onTestFinished(() => lift.mockRestore());

    policy.current = { updateRequired: false, updateUrl: null, moved: false };
    render();
    expect(lift).not.toHaveBeenCalled();

    policy.current = { updateRequired: true, updateUrl: null, moved: false };
    onTestFinished(() => {
      policy.current = { updateRequired: false, updateUrl: null, moved: false };
    });
    render();
    expect(lift).toHaveBeenCalledWith("now");
  });
});
