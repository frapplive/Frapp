import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[] | undefined,
  council: false,
  failed: undefined as unknown,
  warm: vi.fn(),
  ring: undefined as string | undefined,
  signOut: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...real,
    useChapterAccent: () => null,
    useWarmSettingsPages: () => state.warm,
    useMyReleaseRing: () => ({ data: state.ring }),
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions,
        platform: "phone" as const,
        aiAvailable: true,
        council: state.council,
        newSettings: true,
        isModuleEnabled: () => true,
      };
      const all = real.settingsPagesFor(context);
      return {
        // The live list, which this one doesn't wait for.
        pages: [],
        context,
        list: { pages: all, still: all, context },
        ready: state.permissions !== undefined,
        failed: state.failed,
      };
    },
  };
});
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({ council: state.council }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ signOut: state.signOut }),
}));

import {
  OwnSettings,
  ProfileFoot,
  testScreens,
} from "@/frapp/settings/own-settings";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Your own settings on your Profile (#9149), and what stands under the page. */
describe("your settings on your Profile", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["members:view"];
    state.council = false;
    state.failed = undefined;
    state.ring = undefined;
    vi.stubEnv("EXPO_PUBLIC_RELEASE_VERSION", undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (part: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{part}</FrappUi>);
    });
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const names = () =>
    pressables()
      .map((node) => node.props.accessibilityLabel as string)
      .filter(Boolean);
  const row = (label: string) =>
    pressables().find((node) => node.props.accessibilityLabel === label)!;
  const press = (label: string) =>
    act(async () => row(label).props.onPress({ nativeEvent: {} }));

  it("lists your own pages in web's order, but Notifications, which its list opens, and none of the chapter's", async () => {
    state.permissions = ["*"];
    await draw(<OwnSettings />);
    expect(names()).toEqual([
      "Chat",
      "Appearance",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
      "Signed-in devices",
    ]);
  });

  it("opens one on its own screen, its reads begun as a finger lands", async () => {
    await draw(<OwnSettings />);
    await act(async () => row("Linked apps").props.onPressIn());
    expect(state.warm).toHaveBeenCalledWith(["linked-apps"]);
    await press("Linked apps");
    expect(router.push).toHaveBeenCalledWith("/settings-page?page=linked-apps");
  });

  it("keeps its rows when your permissions couldn't be read", async () => {
    state.permissions = undefined;
    state.failed = new TypeError("Network request failed");
    await draw(<OwnSettings />);
    expect(names()).toContain("Account");
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "alert"),
    ).toHaveLength(0);
  });

  it("ends the page on Frapp's own doors, Sign out last", async () => {
    await draw(<ProfileFoot />);
    // A development build has its test screens (`__DEV__` in specs).
    expect(names()).toEqual([
      "Suggestions for Frapp",
      "What's new",
      "Rate Frapp",
      "Terms and privacy",
      "Gallery",
      "Glass test",
      "Sign out",
    ]);
    await press("What's new");
    expect(router.push).toHaveBeenCalledWith("/whats-new");
    await press("Sign out");
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("opens the App Store's review page, and says so when it can't (#9409)", async () => {
    const opened = vi.mocked(Linking.openURL);
    await draw(<ProfileFoot />);
    await press("Rate Frapp");
    expect(opened).toHaveBeenCalledWith(
      "https://apps.apple.com/app/id6812025642?action=write-review",
    );
    expect(state.toast).not.toHaveBeenCalled();
    opened.mockRejectedValueOnce(new Error("no App Store"));
    await press("Rate Frapp");
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "The App Store couldn't be opened." }),
    );
  });

  it("offers Pick your roles while there is one to pick", async () => {
    const pick = vi.fn();
    await draw(<ProfileFoot onPickRoles={pick} />);
    expect(names()[0]).toBe("Pick your roles");
    await press("Pick your roles");
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it("has no Suggestions for Frapp in a council's space, which has no board (#8869)", async () => {
    state.council = true;
    await draw(<ProfileFoot />);
    expect(names()).not.toContain("Suggestions for Frapp");
  });

  it("keeps the test screens off a release build", () => {
    expect(testScreens(false)).toEqual([]);
    expect(testScreens(true).map(({ title }) => title)).toEqual([
      "Gallery",
      "Glass test",
    ]);
  });

  it("ends on the version, and Beta only for a member on it (#7339)", async () => {
    vi.stubEnv("EXPO_PUBLIC_RELEASE_VERSION", "0.52.0");
    state.ring = "stable";
    await draw(<ProfileFoot />);
    expect(screenText(tree!)).toContain("Frapp 0.52.0");
    expect(screenText(tree!)).not.toContain("Beta");
    act(() => tree!.unmount());
    // A member on beta sees that they are, on a build with no version too.
    vi.stubEnv("EXPO_PUBLIC_RELEASE_VERSION", undefined);
    state.ring = "beta";
    await draw(<ProfileFoot />);
    expect(screenText(tree!)).toContain("Beta");
    act(() => tree!.unmount());
    state.ring = "stable";
    await draw(<ProfileFoot />);
    expect(screenText(tree!)).not.toMatch(/^Frapp( \d|$)/m);
  });
});
