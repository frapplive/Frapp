import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { opacity } from "@repo/theme/phone";
import {
  CHAPTER_PROFILE_OVERVIEW_WORDS,
  chapterProfileSettingsFixture,
  failedChapterRead,
} from "@repo/hooks/chapter-profile-fixtures";

const state = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  offline: false,
  update: vi.fn(),
  patch: vi.fn(),
  setBackground: vi.fn(),
  holiday: vi.fn(),
  saveBackground: vi.fn(),
  pickLogo: vi.fn(),
  refetchChapter: vi.fn(),
  refetchConfig: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

// School and council draws on its own spec.
vi.mock("./chapter-profile-affiliations", () => ({
  SchoolAndCouncil: () => null,
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@/lib/chat/chat-background-photo", () => ({
  saveChatBackgroundPick: state.saveBackground,
}));
vi.mock("@/lib/onboarding/chapter-wizard/chapter-logo", () => ({
  pickAndSetChapterLogo: state.pickLogo,
}));
vi.mock("@repo/hooks", async () => {
  const { chapterProfileHookMocks } =
    await import("@repo/hooks/chapter-profile-fixtures");
  const actual = await vi.importActual<
    typeof import("@repo/hooks/settings-chapter-profile")
  >("@repo/hooks/settings-chapter-profile");
  return {
    ...actual,
    useChapterAccent: () => null,
    ...chapterProfileHookMocks(state),
    useChapterChatBackground: () => ({
      data: { background: "plain", holiday_season: true },
      isError: false,
      refetch: vi.fn(),
    }),
    useRequestChatBackgroundPhotoUrl: () => ({ mutateAsync: vi.fn() }),
    useRequestChapterLogoUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmChapterLogo: () => ({ mutateAsync: vi.fn() }),
    useRemoveChapterLogo: () => ({ mutateAsync: vi.fn() }),
  };
});

import { ChapterProfilePageScreen } from "@/frapp/settings/chapter-profile-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";

function settings(over: Record<string, unknown> = {}) {
  const refetch = {
    chapter: state.refetchChapter,
    config: state.refetchConfig,
  };
  return chapterProfileSettingsFixture(refetch, over);
}

/** Settings › Chapter › Chapter profile on the phone (3F4, #7446). */
describe("the phone's Chapter profile", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.settings = settings();
    state.offline = false;
    state.update.mockResolvedValue({});
    state.patch.mockResolvedValue({});
    state.saveBackground.mockResolvedValue({ status: "saved" });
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
  const press = async (label: string) => {
    const node = tree!.root
      .findAll(
        (each) =>
          (each.type as unknown) === "Pressable" &&
          typeof each.props.onPress === "function",
      )
      .find((each) => {
        const name = each.props.accessibilityLabel as string | undefined;
        return name === label || name?.startsWith(`${label}, `);
      });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const input = (label: string) =>
    tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        (node.props.accessibilityLabel === label ||
          node.props.accessibilityLabel.startsWith(`${label}, `)),
    );
  const typeAndLeave = async (label: string, next: string) => {
    await act(async () => input(label).props.onChangeText(next));
    await act(async () => input(label).props.onBlur?.());
  };

  it("draws web's fields and rows in web's order, each with its value", async () => {
    await draw(<ChapterProfilePageScreen />);
    const said = screenText(tree!);
    const order = ["Chapter profile", ...CHAPTER_PROFILE_OVERVIEW_WORDS].map(
      (word) => said.indexOf(word),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).not.toContain("Birthday posts");
    expect(input("Name").props.value).toBe("Northfield");
  });

  it("saves a field when it is left, sending only that field", async () => {
    await draw(<ChapterProfilePageScreen />);
    await typeAndLeave("University", "Northfield Tech");
    expect(state.update).toHaveBeenCalledWith({
      university: "Northfield Tech",
    });
    expect(
      tree!.root.findAll((node) => node.props.accessibilityLabel === "Saved")
        .length,
    ).toBeGreaterThan(0);
  });

  it("says a failed save in an error toast and puts the stored text back", async () => {
    state.update.mockRejectedValue(new Error("nope"));
    await draw(<ChapterProfilePageScreen />);
    await typeAndLeave("Name", "Northfield Alpha");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't save.",
      }),
    );
    expect(input("Name").props.value).toBe("Northfield");
  });

  it("offers Try again when the chapter didn't load", async () => {
    state.settings = settings({
      profile: undefined,
      chapterQuery: failedChapterRead(state.refetchChapter),
    });
    await draw(<ChapterProfilePageScreen />);
    expect(screenText(tree!)).toContain("The chapter profile didn't load");
    await press("Try again");
    expect(state.refetchChapter).toHaveBeenCalled();
  });

  it("says in place when the config didn't load", async () => {
    state.settings = settings({
      configQuery: failedChapterRead(state.refetchConfig),
    });
    await draw(<ChapterProfilePageScreen />);
    expect(screenText(tree!)).toContain(
      "The chapter's look and details didn't load",
    );
  });

  it("holds every field offline, and for a role that can only read", async () => {
    state.offline = true;
    await draw(<ChapterProfilePageScreen />);
    expect(input("Name").props.editable).toBe(false);
    expect(
      tree!.root.findAll(
        (node) => flatStyle(node.props.style)?.opacity === opacity.disabled,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAll(
        (node) =>
          /^Color/.test(node.props.accessibilityLabel ?? "") &&
          node.props.accessibilityState?.disabled === true,
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree?.unmount());
    state.offline = false;
    state.settings = settings({ canManage: false, canEditProfile: false });
    await draw(<ChapterProfilePageScreen />);
    // A role that can only read sees facts, not greyed fields: the value in
    // words, each with a lock whose word is why.
    const typed = tree!.root.findAll(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.accessibilityLabel === "Name",
    );
    expect(typed).toHaveLength(0);
    expect(screenText(tree!)).toContain("Northfield");
    expect(screenText(tree!)).not.toContain(
      "Your role can't change chapter settings.",
    );
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Locked for your role",
      ),
    ).toHaveLength(4);
  });

  it.each([
    ["Chapter mark", "mark"],
    ["Chat background", "background"],
    ["Identity and founding", "identity"],
    ["School and council", "type"],
    ["Vocabulary", "vocabulary"],
  ])("opens %s as its own screen", async (row, view) => {
    await draw(<ChapterProfilePageScreen />);
    await press(row);
    expect(router.push).toHaveBeenCalledWith(
      `/settings-page?page=chapter-profile&view=${view}`,
    );
  });

  it("puts a cleared donation link back, since nothing can clear one", async () => {
    state.settings = settings({
      profile: {
        name: "Northfield",
        university: "Westfield University",
        donation_url: "https://give.example.test",
      },
    });
    await draw(<ChapterProfilePageScreen />);
    await typeAndLeave("Donation link", "");
    expect(input("Donation link").props.value).toBe(
      "https://give.example.test",
    );
    expect(state.update).not.toHaveBeenCalled();
  });

  it("picks its color from the card, without leaving the page", async () => {
    await draw(<ChapterProfilePageScreen />);
    expect(screenText(tree!)).not.toContain("Custom color");
    await press("Color");
    expect(screenText(tree!)).toContain("Custom color");
    expect(router.push).not.toHaveBeenCalled();
    await press("Crimson");
    expect(state.update).toHaveBeenCalledWith({ accent_color: "#A6192E" });
  });

  it.each([
    ["mark", "Short name"],
    ["accent", "Custom color"],
    ["background", "Holiday background this season"],
    ["identity", "Founded year"],
    ["type", "IFC Fraternity"],
    ["vocabulary", "Points term"],
  ] as const)("draws the %s screen", async (view, inside) => {
    await draw(<ChapterProfilePageScreen view={view} />);
    expect(screenText(tree!)).toContain(inside);
  });

  it("checks the founded year before sending anything", async () => {
    await draw(<ChapterProfilePageScreen view="identity" />);
    await typeAndLeave("Founded year", "1600");
    expect(screenText(tree!)).toContain("Enter a year between 1776");
    expect(state.patch).not.toHaveBeenCalled();
    await typeAndLeave("Founded year", "1905");
    expect(state.patch).toHaveBeenCalledWith({
      branding: { founded_at: 1905 },
    });
  });

  it("asks before switching the organization type", async () => {
    await draw(<ChapterProfilePageScreen view="type" />);
    await press("NPC Sorority");
    expect(state.patch).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Switch to NPC Sorority?");
    await press("Switch archetype");
    expect(state.patch).toHaveBeenCalledWith(
      expect.objectContaining({ org_archetype: "npc" }),
    );
  });

  it("saves Points term's two words on their own", async () => {
    await draw(<ChapterProfilePageScreen view="vocabulary" />);
    expect(input("One").props.placeholder).toBe("point");
    await typeAndLeave("More than one", "merits");
    expect(state.patch).toHaveBeenCalledWith({
      vocabulary: { points: "merits" },
    });
  });

  it("saves a swatch at once and says a failure", async () => {
    state.update.mockRejectedValue(new Error("nope"));
    await draw(<ChapterProfilePageScreen view="accent" />);
    await press("Crimson");
    expect(state.update).toHaveBeenCalledWith({ accent_color: "#A6192E" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't save the accent color.",
      }),
    );
  });

  it("saves a background at once", async () => {
    await draw(<ChapterProfilePageScreen view="background" />);
    await press("Midnight");
    expect(state.saveBackground).toHaveBeenCalledWith(
      "midnight",
      expect.anything(),
    );
  });

  it("saves the short name as its own key", async () => {
    await draw(<ChapterProfilePageScreen view="mark" />);
    await typeAndLeave("Short name", "NF");
    expect(state.patch).toHaveBeenCalledWith({
      branding: { short_name: "NF" },
    });
  });

  it("says a logo the library refused", async () => {
    state.pickLogo.mockResolvedValue({
      status: "refused",
      reason: "Logos can be JPEG, PNG, GIF or WebP.",
    });
    await draw(<ChapterProfilePageScreen view="mark" />);
    await press("Upload logo");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't upload the logo. Logos can be JPEG, PNG, GIF or WebP.",
      }),
    );
  });
});
