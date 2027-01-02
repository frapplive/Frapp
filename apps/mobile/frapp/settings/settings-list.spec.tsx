import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import * as ExpoRouter from "expo-router";
import { useRouter } from "expo-router";
import { Text } from "react-native";

const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[] | undefined,
  /** What this phone kept of them, drawn while the live answer is out. */
  kept: undefined as string[] | undefined,
  council: false,
  aiKnown: true,
  failed: undefined as unknown,
  retrying: false,
  retry: vi.fn(),
  warm: vi.fn(),
  /** The grants each draw would start reads by. */
  warmedBy: [] as (readonly string[] | undefined)[],
  ring: undefined as string | undefined,
  chatOnly: false,
  chapterRead: true,
  /** The chapter is still out, and this phone kept its name and look. */
  chapterKept: false,
  chapterFailed: false,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
const chapter = vi.hoisted(() => ({
  name: "Northfield",
  university: "Westfield University",
  accent_color: "#5C2A9D",
  logo_url: null,
  branding: null,
}));
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({
    chapter: state.chapterRead || state.chapterKept ? chapter : undefined,
  }),
}));
vi.mock("@repo/hooks", async () => {
  const search = await vi.importActual<
    typeof import("@repo/hooks/settings-search")
  >("@repo/hooks/settings-search");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const warming = await vi.importActual<
    typeof import("@repo/hooks/use-warm-settings-pages")
  >("@repo/hooks/use-warm-settings-pages");
  const report = await vi.importActual<
    typeof import("@repo/hooks/use-settings-search-report")
  >("@repo/hooks/use-settings-search-report");
  return {
    ...search,
    ...pages,
    ...report,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({
      data: state.chapterRead ? chapter : undefined,
      isError: state.chapterFailed,
    }),
    useWarmSettingsPages: (by: { permissions?: readonly string[] }) => {
      state.warmedBy.push(by.permissions);
      return state.warm;
    },
    useChatOnly: () => state.chatOnly,
    useMyReleaseRing: () => ({ data: state.ring }),
    useWarmSettingsOnOpen: warming.useWarmSettingsOnOpen,
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions as string[] | undefined,
        platform: "phone" as const,
        aiAvailable: true,
        council: state.council,
        isModuleEnabled: () => true,
      };
      const drawnBy = {
        ...context,
        permissions: state.permissions ?? state.kept,
      };
      const drawn = pages.settingsPagesFor(drawnBy);
      // One row short, so what draws the whole list instead is told apart.
      const still = state.aiKnown ? drawn : drawn.slice(0, -1);
      return {
        pages: pages.settingsPagesFor(context),
        context,
        list: { pages: drawn, still, context: drawnBy },
        ready: state.permissions !== undefined && state.aiKnown,
        failed: state.failed,
        retry: state.retry,
        retrying: state.retrying,
      };
    },
  };
});
vi.mock("@repo/hooks/tenant-kind", () => ({
  useIsCouncil: () => state.council,
}));
// Each search's report, as the analytics provider would send it.
const tracked = vi.hoisted(() => vi.fn());
vi.mock("@/lib/use-latest-track", () => ({ useLatestTrack: () => tracked }));
// Chapter › Chat is built (3F7, #7449) and reads the API: its own spec draws
// it. Here a stand-in says whether it was opened in its list's place, and
// another which channel its report queue was opened on.
const opened = vi.hoisted(() => vi.fn());
const queued = vi.hoisted(() => vi.fn());
vi.mock("./chapter-chat-screen", () => ({
  ChapterChatScreen: (props: { straight?: boolean }) => {
    opened(props);
    return null;
  },
  ChannelsScreen: () => null,
  ReportQueueScreen: (props: { channelId?: string }) => {
    queued(props);
    return null;
  },
}));
vi.mock("./resources-screen", () => ({
  ResourcesScreen: () => null,
  DriveScreen: () => null,
}));
vi.mock("./drive-access-review", () => ({
  DriveAccessReviewScreen: () => <Text>{"Drive access review"}</Text>,
}));
vi.mock("./meetings-screen", () => ({
  MeetingsScreen: () => null,
  MeetingSectionsScreen: () => null,
}));
// Draws what a page is given while it is locked (#8877): each control's word,
// and the row for the top.
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => <Text>{"Northfield's plan ended October 31"}</Text>,
}));
vi.mock("./calendar-screen", () => ({
  CalendarScreen: () => (
    <Screen header={null}>
      <Text>{useLock(null) ?? "Open to change"}</Text>
    </Screen>
  ),
  CalendarEventTypesScreen: () => null,
}));
vi.mock("./recruitment-screen", () => ({
  RecruitmentScreen: (props: object) => {
    opened(props);
    return null;
  },
  RecruitmentViewScreen: () => null,
}));
vi.mock("@/lib/settings/settings-search", () => ({ openSetting: vi.fn() }));
// 3F3's pages (#7445) reach the auth session and the sign-in sheets; their
// own specs draw them, so here each is its name.
vi.mock("@/frapp/settings/linked-apps-screen", () => ({
  LinkedAppsScreen: () => "LinkedAppsScreen",
}));
vi.mock("@/frapp/settings/intelligence-screen", () => ({
  IntelligenceScreen: () => "IntelligenceScreen",
}));
vi.mock("@/frapp/settings/account-screen", () => ({
  AccountScreen: () => "AccountScreen",
}));

import { openSetting } from "@/lib/settings/settings-search";
import { ChapterSettingsScreen } from "@/frapp/settings/settings-list";
import {
  BUILT_PAGE_SCREENS,
  SettingsPageScreen,
} from "@/frapp/settings/settings-page-screen";
import { BUILT_SETTINGS_PAGES, SETTINGS_WINDOW_WORDS } from "@repo/hooks";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import { useLock } from "@repo/ui/phone/locked";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { screenText } from "@/test/screen-text";

/**
 * Chapter settings on the phone (3F, #6456; R12Phones): the same pages, words
 * and order as web's window, and each page's settings. Your own settings are
 * `own-settings.spec.tsx`'s.
 */
describe("Chapter settings on the phone", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["members:view"];
    state.kept = undefined;
    state.council = false;
    state.chatOnly = false;
    state.chapterRead = true;
    state.chapterKept = false;
    state.chapterFailed = false;
    state.aiKnown = true;
    state.failed = undefined;
    state.retrying = false;
    state.ring = undefined;
    vi.stubEnv("EXPO_PUBLIC_RELEASE_VERSION", undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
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
  const { __blur, __refocus } = ExpoRouter as unknown as {
    __blur: () => void;
    __refocus: () => void;
  };
  const loading = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "progressbar" &&
        node.props.accessibilityLabel === label,
    ).length;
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

  // #7605: a page's reads start before the member gets there, as on web.
  it("starts the list's first few pages' reads as it opens", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    expect(state.warm).toHaveBeenCalledTimes(1);
    expect(state.warm).toHaveBeenCalledWith([
      "chapter-profile",
      "semester",
      "billing",
    ]);
  });

  // #9459: as web's window, from what this phone kept.
  it("draws its list as this phone last had it, and goes nowhere by it", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain("Reports and data");
    expect(state.warm).not.toHaveBeenCalled();
    act(() => tree!.unmount());

    // Only as far as nothing can still move.
    state.aiKnown = false;
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain("Semester");
    expect(screenText(tree!)).not.toContain("Reports and data");
  });

  it("holds its loading shape with one row or none to draw", async () => {
    for (const kept of [undefined, ["members:view", "channels:manage"]]) {
      state.permissions = undefined;
      state.kept = kept;
      await draw(<ChapterSettingsScreen />);
      expect(loading("Loading Chapter settings")).toBeGreaterThan(0);
      expect(screenText(tree!)).not.toContain("Chapter chat");
      expect(router.replace).not.toHaveBeenCalled();
      act(() => tree!.unmount());
    }
  });

  it("searches the kept list, and starts no reads from it", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    await draw(<ChapterSettingsScreen />);
    await type("semester");
    expect(names().some((name) => name?.startsWith("Semester"))).toBe(true);
    expect(state.warm).not.toHaveBeenCalled();
    expect(state.warmedBy.at(-1)).toBeUndefined();
  });

  it("leaves a page opened from it alone when the live answer lands", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    await draw(<ChapterSettingsScreen />);
    act(() => __blur());
    state.permissions = ["members:view", "channels:manage"];
    const screen = (
      <FrappUi>
        <ChapterSettingsScreen />
      </FrappUi>
    );
    await act(async () => tree!.update(screen));
    expect(router.replace).not.toHaveBeenCalled();
    // Back on the list, it goes to their one page.
    act(() => __refocus());
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("doesn't leave a search for a chair's one page", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    await draw(<ChapterSettingsScreen />);
    await type("dark");
    state.permissions = ["members:view", "channels:manage"];
    await type("dar");
    expect(router.replace).not.toHaveBeenCalled();
    await type("");
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("says so when the live answer leaves them nothing here", async () => {
    state.permissions = [];
    state.kept = ["*"];
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain(SETTINGS_WINDOW_WORDS.notYours);
  });

  it("names a page that waits for the access check, and draws none of it", async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <GateOpenProvider value={false}>
            <SettingsPageScreen id="linked-apps" />
          </GateOpenProvider>
        </FrappUi>,
      );
    });
    expect(loading("Linked apps")).toBeGreaterThan(0);
    expect(screenText(tree!)).not.toContain("LinkedAppsScreen");
  });

  it("keeps that list up when the check failed", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    state.failed = new Error("offline");
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain("Reports and data");
  });

  it("starts a row's reads as a finger lands on it", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    state.warm.mockClear();
    const row = pressables().find((each) =>
      (each.props.accessibilityLabel as string | undefined)?.startsWith(
        "Semester",
      ),
    )!;
    await act(async () => row.props.onPressIn());
    expect(state.warm).toHaveBeenCalledWith(["semester"]);
  });

  it("opens a page by its own screen", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    await press("Semester");
    expect(router.push).toHaveBeenCalledWith("/settings-page?page=semester");
  });

  it("lists an exec's fourteen Chapter pages, in web's order", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    const said = screenText(tree!);
    expect(names()).toContain("Chapter profile, Northfield");
    expect(said).toContain("Reports and data");
    expect(said.indexOf("Plan and billing")).toBeLessThan(
      said.indexOf("Roles and permissions"),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("opens Chapter profile from the chapter's own card", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain("Northfield\nWestfield University");
    await press("Chapter profile");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chapter-profile",
    );
    act(() => tree!.unmount());
    state.chapterRead = false;
    await draw(<ChapterSettingsScreen />);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "progressbar" &&
          node.props.accessibilityLabel === "Chapter profile",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("draws the chapter's card as this phone kept it while the chapter is out", async () => {
    state.permissions = ["*"];
    state.chapterRead = false;
    state.chapterKept = true;
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).toContain("Westfield University");
    await press("Chapter profile");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chapter-profile",
    );
  });

  it("keeps Chapter profile a row to open when the chapter didn't load", async () => {
    state.permissions = ["*"];
    state.chapterRead = false;
    state.chapterFailed = true;
    await draw(<ChapterSettingsScreen />);
    await press("Chapter profile");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chapter-profile",
    );
  });

  // #7573: the clusters are named, as on web, and no two pages share a name.
  it("names the Chapter clusters, and the chapter's own Chat and Intelligence", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    const said = screenText(tree!);
    const order = ["People", "Features", "Records"].map((word) =>
      said.indexOf(word),
    );
    // The first is the chapter's own, under its card: it needs no name.
    expect(said).not.toContain("General");
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).toContain("Chapter chat");
    expect(said).toContain("Chapter Intelligence");
  });

  it("goes straight to a chair's one area: no list of one (R12Phones)", async () => {
    state.permissions = ["members:view", "channels:manage"];
    await draw(<ChapterSettingsScreen />);
    expect(router.replace).toHaveBeenCalledWith(
      "/settings-page?page=chapter-chat&straight=1",
    );
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("gives a council no Chapter pages (#5933)", async () => {
    state.permissions = ["*"];
    state.council = true;
    await draw(<ChapterSettingsScreen />);
    expect(screenText(tree!)).not.toContain("Chapter profile");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("backs out of a chair's one area to the Chapter tab, not a list of one", async () => {
    state.permissions = ["members:view", "channels:manage"];
    await draw(<SettingsPageScreen id="chapter-chat" straight />);
    expect(opened).toHaveBeenCalledWith(
      expect.objectContaining({ straight: true }),
    );
  });

  it("hands Recruitment the row a notice opens it at (#8526)", async () => {
    state.permissions = ["*"];
    await draw(<SettingsPageScreen id="recruitment" setting="card-channel" />);
    expect(opened).toHaveBeenCalledWith(
      expect.objectContaining({ setting: "card-channel" }),
    );
  });

  it("opens a page a chat only chapter can't change on Read only, its controls as facts (#8877)", async () => {
    state.permissions = ["*"];
    await draw(<SettingsPageScreen id="calendar" />);
    expect(screenText(tree!)).toContain("Open to change");
    act(() => tree?.unmount());
    state.chatOnly = true;
    await draw(<SettingsPageScreen id="calendar" />);
    expect(screenText(tree!)).toContain("Northfield's plan ended October 31");
    expect(screenText(tree!)).toContain("Read only");
    expect(screenText(tree!)).not.toContain("Open to change");
  });

  it("opens one channel's reports from the route's item, as a channel's Details links it (#7899)", async () => {
    state.permissions = ["members:view", "channels:manage"];
    await draw(
      <SettingsPageScreen id="chapter-chat" view="reports" item="ch1" />,
    );
    expect(queued).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: "ch1" }),
    );
    expect(opened).not.toHaveBeenCalled();
  });

  it("opens the review of access in Drive as a screen of its own (#6598)", async () => {
    state.permissions = ["*"];
    await draw(<SettingsPageScreen id="resources" view="drive-access" />);
    expect(screenText(tree!)).toContain("Drive access review");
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

  // #7838: a grants read that gave up would otherwise hold the skeleton
  // (and the launch gate and move timer with it) for good.
  it("says a failed grants read with Try again in place of a Chapter page's skeleton", async () => {
    state.permissions = undefined;
    state.failed = new TypeError("Network request failed");
    await draw(<SettingsPageScreen id="members" />);
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "alert")
        .length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityRole === "progressbar",
      ),
    ).toHaveLength(0);
    expect(names()).toContain("Back to Chapter settings");
    await press("Try again");
    expect(state.retry).toHaveBeenCalledTimes(1);
  });

  it("says a failed grants read in place of the Chapter list's rows", async () => {
    state.permissions = undefined;
    state.failed = new TypeError("Network request failed");
    await draw(<ChapterSettingsScreen />);
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "alert")
        .length,
    ).toBeGreaterThan(0);
    await press("Try again");
    expect(state.retry).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("dims Try again in place while the grants are read again", async () => {
    state.permissions = undefined;
    state.failed = new TypeError("Network request failed");
    state.retrying = true;
    await draw(<SettingsPageScreen id="members" />);
    const button = pressables().find(
      (each) => each.props.accessibilityLabel === "Try again",
    );
    expect(button?.props.accessibilityState?.busy).toBe(true);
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
    state.permissions = ["*"];
    state.aiKnown = false;
    await draw(<SettingsPageScreen id="chapter-intelligence" />);
    expect(screenText(tree!)).not.toContain("Your role can't");
  });

  it("waits for the grants before deciding there is one area", async () => {
    state.permissions = undefined;
    await draw(<ChapterSettingsScreen />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("keeps its title over Search settings (2026-12-19)", async () => {
    await draw(<ChapterSettingsScreen />);
    const header = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.accessibilityRole === "header",
    );
    expect(header.map((node) => node.props.accessibilityLabel)).toContain(
      "Chapter settings",
    );
    expect(names()).not.toContain("Cancel");
  });

  it("searches settings, the pages it names first, under their groups", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    await type("points");
    const said = screenText(tree!);
    // No count line: the cap read as a total ("12 results").
    expect(said).not.toMatch(/\d+ results?/);
    // Lit, the words are drawn in runs: the rows' names read whole.
    const rows = names().filter(Boolean);
    expect(rows.indexOf("Points and hours")).toBeGreaterThanOrEqual(0);
    expect(rows.indexOf("Points and hours")).toBeLessThan(
      rows.indexOf("Points goal, Points and hours"),
    );
    // The best find's group leads.
    expect(said.indexOf("Chapter settings")).toBeLessThan(
      said.indexOf("Points and hours"),
    );
    expect(said).not.toContain("Terms and privacy");
  });

  it("reads only names for a letter or two", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    await type("bl");
    expect(names()).toContain("Blocked members, Chat");
    expect(screenText(tree!)).not.toContain("Document types");
  });

  it("finds What's new and Terms and privacy as rows of Your settings", async () => {
    await draw(<ChapterSettingsScreen />);
    await type("what's new");
    await press("What's new");
    expect(router.push).toHaveBeenCalledWith("/whats-new");
  });

  it("opens the App Store's review page from a search for it (#9409)", async () => {
    await draw(<ChapterSettingsScreen />);
    await type("review");
    await press("Rate Frapp");
    expect(Linking.openURL).toHaveBeenCalledWith(
      "https://apps.apple.com/app/id6812025642?action=write-review",
    );
    expect(tracked).toHaveBeenCalledWith(
      "settings-searched",
      expect.objectContaining({ opened_kind: "link", opened_id: "rate" }),
    );
  });

  it("empties the search and goes back to the list on its X", async () => {
    state.permissions = ["*"];
    await draw(<ChapterSettingsScreen />);
    await type("quiet");
    await press("Clear search");
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.value).toBe("");
    expect(screenText(tree!)).toContain("Semester");
    expect(names()).not.toContain("Clear search");
  });

  it("reports each search once it ends, by its shape only", async () => {
    await draw(<ChapterSettingsScreen />);
    await type("q");
    await type("quiet");
    expect(tracked).not.toHaveBeenCalled();
    await press("Quiet hours");
    expect(tracked).toHaveBeenCalledTimes(1);
    expect(tracked).toHaveBeenCalledWith(
      "settings-searched",
      expect.objectContaining({
        surface: "list",
        query_length: 5,
        opened_kind: "setting",
        opened_id: "quiet-hours",
        zero_result: false,
      }),
    );
    // Back on the same results, another open is a report of its own, and
    // the X after it adds no "nothing".
    await press("Quiet hours");
    expect(tracked).toHaveBeenCalledTimes(2);
    await press("Clear search");
    expect(tracked).toHaveBeenCalledTimes(2);
    // A search cleared on nothing is reported as opening nothing.
    await type("zzzz");
    await press("Clear search");
    expect(tracked).toHaveBeenLastCalledWith(
      "settings-searched",
      expect.objectContaining({
        result_count: 0,
        zero_result: true,
        opened_kind: "none",
        opened_id: null,
      }),
    );
  });

  it("opens a match on a built page there, not where it is today (3F2, #7444)", async () => {
    await draw(<ChapterSettingsScreen />);
    await type("quiet");
    await press("Quiet hours");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=notifications",
    );
    expect(vi.mocked(openSetting)).not.toHaveBeenCalled();
  });

  it("has a screen for every page built in the new look, and only those", () => {
    expect(Object.keys(BUILT_PAGE_SCREENS).sort()).toEqual(
      [...BUILT_SETTINGS_PAGES].sort(),
    );
  });

  it("opens a search for a page's list on the list", async () => {
    await draw(<ChapterSettingsScreen />);
    await type("unblock");
    await press("Blocked members");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chat&view=blocked",
    );
  });
});
