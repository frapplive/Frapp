import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[] | undefined,
  council: false,
  aiKnown: true,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const search = await vi.importActual<
    typeof import("@repo/hooks/settings-search")
  >("@repo/hooks/settings-search");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  return {
    ...search,
    ...pages,
    useChapterAccent: () => null,
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions,
        platform: "phone" as const,
        aiAvailable: true,
        council: state.council,
        isModuleEnabled: () => true,
      };
      return {
        pages: pages.settingsPagesFor(context),
        context,
        ready: state.permissions !== undefined && state.aiKnown,
      };
    },
  };
});
vi.mock("@/lib/tenant-kind", () => ({ useIsCouncil: () => state.council }));
// Chapter › Chat is built (3F7, #7449) and reads the API: its own spec draws
// it. Here a stand-in says whether it was opened in its list's place.
const opened = vi.hoisted(() => vi.fn());
vi.mock("./chapter-chat-screen", () => ({
  ChapterChatScreen: (props: { straight?: boolean }) => {
    opened(props);
    return null;
  },
  ChannelsScreen: () => null,
  ReportQueueScreen: () => null,
}));
vi.mock("./resources-screen", () => ({
  ResourcesScreen: () => null,
  DriveScreen: () => null,
}));
vi.mock("./meetings-screen", () => ({
  MeetingsScreen: () => null,
  MeetingSectionsScreen: () => null,
}));
vi.mock("./calendar-screen", () => ({
  CalendarScreen: () => null,
  CalendarEventTypesScreen: () => null,
}));
vi.mock("@/lib/settings/settings-search", () => ({ openSetting: vi.fn() }));

import { openSetting } from "@/lib/settings/settings-search";
import { SettingsListScreen } from "@/frapp/settings/settings-list";
import {
  BUILT_PAGE_SCREENS,
  SettingsPageScreen,
} from "@/frapp/settings/settings-page-screen";
import { BUILT_SETTINGS_PAGES } from "@repo/hooks";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/**
 * Settings on the phone (3F, #6456; R12Phones): two lists, the same pages,
 * words and order as web's window, and each page's settings until it is
 * built.
 */
describe("the phone's Settings lists", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["members:view"];
    state.council = false;
    state.aiKnown = true;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const names = () =>
    pressables().map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (words: string) => {
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText(words));
  };

  it("lists User's five pages from Profile, then What's new and Terms and privacy", async () => {
    await draw(<SettingsListScreen area="personal" />);
    const said = screenText(tree!);
    const order = [
      "Notifications",
      "Chat",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
      "What's new",
      "Terms and privacy",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).not.toContain("Chapter profile");
  });

  it("opens a page by its own screen", async () => {
    await draw(<SettingsListScreen area="personal" />);
    await press("Linked apps");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=linked-apps",
    );
  });

  it("lists an exec's fourteen Chapter pages, in web's order", async () => {
    state.permissions = ["*"];
    await draw(<SettingsListScreen area="chapter" />);
    const said = screenText(tree!);
    expect(said).toContain("Chapter profile");
    expect(said).toContain("Reports and data");
    expect(said.indexOf("Plan and billing")).toBeLessThan(
      said.indexOf("Roles and permissions"),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes straight to a chair's one area: no list of one (R12Phones)", async () => {
    state.permissions = ["members:view", "channels:manage"];
    await draw(<SettingsListScreen area="chapter" />);
    expect(router.replace).toHaveBeenCalledWith(
      "/x/settings-page?page=chapter-chat&straight=1",
    );
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("gives a council no Chapter pages (#5933)", async () => {
    state.permissions = ["*"];
    state.council = true;
    await draw(<SettingsListScreen area="chapter" />);
    expect(screenText(tree!)).not.toContain("Chapter profile");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("backs out of a chair's one area to the chapter's page, not a list of one", async () => {
    state.permissions = ["members:view", "channels:manage"];
    await draw(<SettingsPageScreen id="chapter-chat" straight />);
    expect(opened).toHaveBeenCalledWith(
      expect.objectContaining({ straight: true }),
    );
  });

  it("holds a built Chapter page in its shape until the grants are read", async () => {
    state.permissions = undefined;
    await draw(<SettingsPageScreen id="members" view="fields" />);
    expect(screenText(tree!)).not.toContain("Your role can't");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "progressbar" &&
          node.props.accessibilityLabel === "Members and invites",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("keeps a built page opened in its list's place from naming the list", async () => {
    state.permissions = undefined;
    await draw(<SettingsPageScreen id="roles" />);
    expect(names()).toContain("Back to Chapter settings");
    act(() => tree!.unmount());
    await draw(<SettingsPageScreen id="roles" straight />);
    expect(names()).not.toContain("Back to Chapter settings");
  });

  it("calls nothing someone else's until the AI read answers", async () => {
    state.aiKnown = false;
    await draw(<SettingsPageScreen id="intelligence" />);
    expect(screenText(tree!)).not.toContain("Your role can't");
  });

  it("waits for the grants before deciding there is one area", async () => {
    state.permissions = undefined;
    await draw(<SettingsListScreen area="chapter" />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("searches settings, under User and Chapter", async () => {
    state.permissions = ["*"];
    await draw(<SettingsListScreen area="personal" />);
    await type("points");
    const said = screenText(tree!);
    expect(said).toMatch(/\d+ results/);
    expect(said).toContain("User");
    expect(said).toContain("Points and hours · Points");
    expect(said).not.toContain("Terms and privacy");
  });

  it("lists a page's settings under its tabs, each opening where it lives today", async () => {
    state.permissions = ["*"];
    await draw(<SettingsPageScreen id="points-and-hours" />);
    const said = screenText(tree!);
    expect(said).toContain("Points and hours");
    expect(said).toContain("Service hours");
    await press("Service hours rules");
    expect(vi.mocked(openSetting)).toHaveBeenCalledWith(
      router,
      expect.objectContaining({ id: "service-rules" }),
      expect.objectContaining({ chapterFeatures: true }),
    );
  });

  it("opens a match on a built page there, not where it is today (3F2, #7444)", async () => {
    await draw(<SettingsListScreen area="personal" />);
    await type("quiet");
    await press("Quiet hours");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=notifications",
    );
    expect(vi.mocked(openSetting)).not.toHaveBeenCalled();
  });

  it("has a screen for every page built in the new look, and only those", () => {
    expect(Object.keys(BUILT_PAGE_SCREENS).sort()).toEqual(
      [...BUILT_SETTINGS_PAGES].sort(),
    );
  });

  it("opens a search for a page's list on the list", async () => {
    await draw(<SettingsListScreen area="personal" />);
    await type("unblock");
    await press("Blocked members");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=chat&view=blocked",
    );
  });

  it("says a page only the web dashboard changes is changed there", async () => {
    state.permissions = ["*"];
    await draw(<SettingsPageScreen id="billing" />);
    expect(screenText(tree!)).toContain("Changed on the web dashboard.");
  });

  it("says so at a page the viewer has nothing on", async () => {
    await draw(<SettingsPageScreen id="logs" />);
    expect(screenText(tree!)).toContain(
      "Your role can't change anything on this page.",
    );
    expect(names()).toContain("Back to Chapter settings");
  });
});
