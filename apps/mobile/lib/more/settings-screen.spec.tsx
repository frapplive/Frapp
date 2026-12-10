/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { AI_SETTINGS_COPY, FRAPP_AI_COPY } from "@repo/validation";
import { SectionHeader } from "@/components/list-section";
import { PRIVACY_LINK } from "@/lib/more/legal";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  defaultNotificationCategoryState,
  NOTIFICATION_CATEGORIES,
} from "@repo/validation";
import { PUSH_PRIMER_STORAGE_KEY } from "@/lib/notifications/primer";
import { reactNativeStub } from "@/test/react-native-stub";
import { FrappThemeProvider } from "@/lib/theme";
import { expectBackRow } from "@/test/back-row";
import { screenText } from "@/test/screen-text";
import { markWhatsNewQuiet, markWhatsNewRead } from "@/lib/whats-new";

/**
 * s16 Settings, rendered. It renders `app/(app)/preferences.tsx` but lives
 * here: a spec under `app/` ships as a route module (`lib/routes.spec.ts`).
 *
 * Everything below the screen is stubbed at its own seam: the preference
 * sync hook has its own spec (`lib/use-notification-preferences-sync.spec.tsx`),
 * and the session, push permission and delete-account prompt each sit behind
 * a module whose native half doesn't exist under vitest. The primer module is
 * real, so the push switch's accept runs the same `acceptPrimer()` as the s03
 * card, and its stored decision lands in the suite's AsyncStorage mock.
 */

type PushStatus = { granted: boolean; canAskAgain: boolean; status: string };

/**
 * What each test sets before it renders: the permission list, the push
 * module's answers, and the quiet-hours switch. Hoisted so the module mocks
 * below can read it.
 */
const state = vi.hoisted(() => ({
  setNudges: vi.fn(),
  // The Read receipts switch (#5519).
  readReceipts: { enabled: true, ready: true, failed: false },
  setReadReceipts: vi.fn(),
  // Play GIFs automatically (Winston, 2026-11-30).
  autoplayGifs: { enabled: true, ready: true, failed: false },
  setAutoplayGifs: vi.fn(),
  permissions: [] as string[],
  // Whether the tenant is known to be a chapter (`useServesChapterFeatures`).
  chapterFeatures: false,
  // Whether it is known to be a council (`useIsCouncil`, #5933).
  council: false,
  signOut: vi.fn(async () => undefined),
  pushReason: null as string | null,
  quietHoursEnabled: false,
  // `null` is a signed-in member whose token names no chapter (#5104).
  chapterId: "chapter-1" as string | null,
  getPushPermission: (() =>
    new Promise(() => undefined)) as () => Promise<PushStatus | null>,
  isPushChannelBlocked: (async () => false) as () => Promise<boolean>,
  requestPushPermission: vi.fn<() => Promise<boolean>>(async () => true),
  openSettings: vi.fn(async () => undefined),
  // The member's AI consent read: `null` is a server with AI off.
  aiConsent: null as null | {
    answer: "yes" | "no" | null;
    sheet_changed: boolean;
  },
  // The chapter's AI switches, behind the Chapter AI row.
  aiChapter: {
    ask: true,
    meeting_notes: false,
    chat_source: true,
    can_change: true,
    updated_at: null,
  } as Record<string, unknown>,
}));

// The suite's stub has no `Linking`; the push switch's fallback opens the OS
// settings through it.
// `@repo/validation`'s beta list, emptied so these specs draw every
// notification switch as they do with dues on. The beta's own case, dues
// off, sets `betaOff.keys`.
const betaOff = vi.hoisted(() => ({ keys: [] as string[] }));
// An arrival from outside hands off to the new Frapp (3F10); these cases
// open today's screen from inside the app (`link-arrival.spec.ts`).
vi.mock("@/lib/links/link-handoff", () => ({
  useLinkHandoff: () => false,
  useTaskLinkHandoff: () => false,
}));
vi.mock("@repo/validation/beta-off-modules", () => ({
  get BETA_OFF_MODULES() {
    return betaOff.keys;
  },
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));
afterEach(() => {
  betaOff.keys = [];
});

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    Linking: { openSettings: () => state.openSettings() },
  };
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBlockedUserIds: () => ({ data: [], isPending: false, isError: false }),
  useFrappAiChoice: () => ({
    consent: state.aiConsent,
    providers: ["Anthropic", "Google"],
    notNow: aiNotNow,
    turnOn: vi.fn(),
    pending: false,
  }),
  // The Activity card's switch (#5464), drawn for every member.
  useActivityNudgeSettings: () => ({ data: { enabled: true } }),
  useSetActivityNudgesEnabled: () => ({ mutate: state.setNudges }),
  useReadReceiptsSetting: () => ({
    ...state.readReceipts,
    pending: false,
    setEnabled: state.setReadReceipts,
  }),
  useAutoplayGifsSetting: () => ({
    ...state.autoplayGifs,
    pending: false,
    setEnabled: state.setAutoplayGifs,
  }),
  useChapterChatLevel: () => ({
    data: "all",
    isPending: false,
    isError: false,
  }),
  useSetChapterChatLevel: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useCurrentChapter: () => ({
    data: undefined,
    isPending: true,
    isError: false,
  }),
  useDeleteAccount: () => ({ mutateAsync: vi.fn(), isPending: false }),
  usePermissionList: () => state.permissions,
  useAiConsent: () => ({ data: null }),
  useAiChapterSettings: (options: { enabled?: boolean }) => ({
    data: options.enabled ? state.aiChapter : undefined,
  }),
}));

// Linked apps has its own spec (`components/settings/linked-apps-section.spec.tsx`);
// this one only checks the rest of Settings.
vi.mock("@/components/settings/linked-apps-section", () => ({
  LinkedAppsSection: "LinkedAppsSection",
  SignInSection: () => null,
}));

vi.mock("@/lib/tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tenant-kind")>()),
  useServesChapterFeatures: () => state.chapterFeatures,
  useIsCouncil: () => state.council,
}));

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ signOut: state.signOut }),
}));

vi.mock("@/lib/account/delete-account-prompt", () => ({
  confirmDeleteAccount: vi.fn(),
}));

vi.mock("@/lib/notifications/push", () => ({
  getPushPermission: () => state.getPushPermission(),
  isPushChannelBlocked: () => state.isPushChannelBlocked(),
  requestPushPermission: () => state.requestPushPermission(),
  pushUnavailableReason: () => state.pushReason,
}));

// The native picker has no JS half under vitest; quiet-hours-section.spec.tsx
// covers the section itself.
vi.mock("@react-native-community/datetimepicker", () => ({
  default: "DateTimePicker",
  DateTimePickerAndroid: { open: vi.fn() },
}));

vi.mock("@/lib/use-notification-preferences-sync", () => ({
  deviceTimeZone: () => "America/New_York",
  useNotificationPreferencesSync: () => ({
    quietHoursEnabled: state.quietHoursEnabled,
    setQuietHoursEnabled: vi.fn(),
    categories: defaultNotificationCategoryState(),
    setCategory: vi.fn(),
    categoriesEditable: state.chapterId !== null,
    quietHoursWindow: { start: "22:00", end: "07:00", tz: "America/New_York" },
    setQuietHoursWindow: vi.fn(),
    isHydrated: true,
    hydrationRecovered: false,
    persistenceFailed: false,
    isAuthenticated: true,
    chapterId: state.chapterId,
    quietHoursSync: "synced",
    categorySync: "synced",
  }),
}));

vi.mock("@/components/settings/blocked-members-sheet", () => ({
  BlockedMembersSheet: "BlockedMembersSheet",
}));

// Meet Frapp Intelligence as a stand-in whose `present` a spec can see; the sheet
// itself has its own spec (`components/ai/meet-frapp-ai.spec.tsx`).
const aiSheet = vi.hoisted(() => ({ present: vi.fn() }));
const aiNotNow = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/components/ai/meet-frapp-ai", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    MeetFrappAiSheet: forwardRef(function MeetFrappAiSheet(_props, ref) {
      useImperativeHandle(ref, () => aiSheet);
      return null;
    }),
  };
});

// The density sheet as a stand-in whose `present` a spec can see.
const densitySheet = vi.hoisted(() => ({ present: vi.fn() }));
vi.mock("@/components/settings/chat-density-sheet", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    ChatDensitySheet: forwardRef(function ChatDensitySheet(_props, ref) {
      useImperativeHandle(ref, () => densitySheet);
      return null;
    }),
  };
});

// A purple chapter, so a control painted house gold fails.
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#CB9FFF",
    accentPrimary: "#8E4EC6",
    accentOnPrimary: "#FFFFFF",
    logoUrl: null,
    chapterName: null,
  }),
}));

import SettingsScreen from "@/app/(app)/preferences";
import { confirmDeleteAccount } from "@/lib/account/delete-account-prompt";
import { AnalyticsContext } from "@/lib/analytics-provider";

const mounted: ReactTestRenderer[] = [];

/**
 * Renders Settings at one of its pages (#6032): `null` is the first page, the
 * list of rows; each other value is the `?page=` a row pushes. Most of what
 * this file checks lives on Notifications, so that is the default.
 */
function render(
  track: ((name: string, properties?: object) => void) | null = null,
  page: string | null = "notifications",
): ReactTestRenderer {
  vi.mocked(useLocalSearchParams).mockReturnValue(page ? { page } : {});
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <AnalyticsContext.Provider value={track}>
        <FrappThemeProvider>
          <SettingsScreen />
        </FrappThemeProvider>
      </AnalyticsContext.Provider>,
    );
  });
  mounted.push(tree);
  return tree;
}

beforeEach(() => {
  vi.mocked(useLocalSearchParams).mockReturnValue({});
  state.chapterFeatures = false;
  state.council = false;
  state.permissions = [];
  state.pushReason = null;
  state.quietHoursEnabled = false;
  state.chapterId = "chapter-1";
  state.getPushPermission = () => new Promise(() => undefined);
  state.isPushChannelBlocked = async () => false;
  state.requestPushPermission.mockReset().mockResolvedValue(true);
  state.openSettings.mockReset().mockResolvedValue(undefined);
  vi.mocked(AsyncStorage.setItem).mockClear();
});

afterEach(() => {
  act(() => {
    for (const tree of mounted.splice(0)) tree.unmount();
  });
});

/** Lets the permission reads and the tap handler's awaits settle. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

function pushSwitches(tree: ReactTestRenderer) {
  return tree.root.findAll(
    (node) =>
      (node.type as unknown) === "Switch" &&
      String(node.props.accessibilityLabel).startsWith("Push notifications"),
  );
}

function pushSwitch(tree: ReactTestRenderer) {
  const found = pushSwitches(tree);
  expect(found).toHaveLength(1);
  return found[0];
}

/** The push row drawn while the permission is unread or unreadable. */
function pushFallbackRow(tree: ReactTestRenderer) {
  return tree.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === "Push notifications",
  );
}

/** The stored primer decisions, in the order they were written. */
function primerWrites(): unknown[] {
  return vi
    .mocked(AsyncStorage.setItem)
    .mock.calls.filter(([key]) => key === PUSH_PRIMER_STORAGE_KEY)
    .map(([, value]) => value);
}

/** #3022. s16 opens from You's Settings row and draws `‹ You`. */
describe("Settings back row (#3022)", () => {
  it("draws ‹ You above the title", () => {
    const tree = render(null, null);

    expect(screenText(tree).startsWith("You\nSettings")).toBe(true);
    expectBackRow(tree, "You", "/you");
  });

  it.each([
    ["notifications", "Notifications"],
    ["chat", "Chat"],
    ["apps", "Linked apps"],
    ["account", "Account"],
  ])("draws ‹ Settings above the %s page's title (#6032)", (page, title) => {
    const tree = render(null, page);

    expect(screenText(tree).startsWith(`Settings\n${title}`)).toBe(true);
    expectBackRow(tree, "Settings", "/preferences");
  });
});

/**
 * The first page (#6032): a short list of rows in web's rail order, each a
 * glyph, a label, its value and a chevron, pushing its own page.
 */
describe("Settings first page", () => {
  const rowLabels = (tree: ReactTestRenderer) =>
    tree.root
      .findAll(
        (node) =>
          typeof node.props.label === "string" &&
          typeof node.props.onPress === "function" &&
          node.props.leading !== undefined,
      )
      .map((node) => node.props.label);

  it("lists the pages in web's order, under the same groups", () => {
    state.aiConsent = { answer: "yes", sheet_changed: false };
    state.chapterFeatures = true;
    const tree = render(null, null);
    const headers = tree.root
      .findAll((node) => node.type === SectionHeader)
      .map((node) => node.props.children);
    expect(headers).toEqual(["My account", "In your chapter", "About"]);
    expect(rowLabels(tree).slice(0, 6)).toEqual([
      "Notifications",
      "Chat",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
      "Blocked members",
    ]);
    // Values a member reads at a glance.
    const text = screenText(tree);
    expect(text).toContain("Cozy");
    expect(text).toContain("On");
    // Nothing that belongs on a page sits on the first one.
    expect(text).not.toContain("Quiet hours");
    expect(text).not.toContain("Sign out");
    expect(text).not.toContain("Appearance");
    state.aiConsent = null;
    state.chapterFeatures = false;
  });

  it("has no Linked apps row until the tenant is known to be a chapter (#5933)", () => {
    expect(screenText(render(null, null))).not.toContain("Linked apps");
  });

  it("holds the Linked apps page's chapter reads back from a council, which a search can still open (#5933)", () => {
    const linkedApps = (tree: ReactTestRenderer) =>
      tree.root.findAll(
        (node) => (node.type as unknown) === "LinkedAppsSection",
      );
    state.chapterFeatures = true;
    expect(linkedApps(render(null, "apps"))).toHaveLength(1);

    state.chapterFeatures = false;
    state.council = true;
    const council = render(null, "apps");
    expect(linkedApps(council)).toHaveLength(0);
    expect(screenText(council)).toContain("A council has no linked apps.");

    // While the tenant's kind is still being read, nothing is sent and
    // nothing is claimed.
    state.council = false;
    const unknown = render(null, "apps");
    expect(linkedApps(unknown)).toHaveLength(0);
    expect(screenText(unknown)).not.toContain("council");
  });
});

/**
 * Settings → Account (#6032): Sign out and Delete account, moved off the
 * first page with their words and behaviour unchanged.
 */
describe("Settings account page", () => {
  const accountRow = (tree: ReactTestRenderer, label: string) =>
    tree.root.find(
      (node) =>
        node.props.label === label && typeof node.props.onPress === "function",
    );

  it("signs out and returns to sign-in", async () => {
    const replace = vi.mocked(useRouter().replace);
    replace.mockClear();
    state.signOut.mockClear();
    const tree = render(null, "account");
    await act(async () => {
      accountRow(tree, "Sign out").props.onPress();
    });
    expect(state.signOut).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/(auth)/sign-in");
  });

  it("asks before deleting the account, and signs out once it is deleted", async () => {
    const confirm = vi.mocked(confirmDeleteAccount);
    confirm.mockClear();
    state.signOut.mockClear();
    const tree = render(null, "account");
    const row = accountRow(tree, "Delete account");
    expect(row.props.destructive).toBe(true);
    expect(row.props.accessibilityHint).toBe(
      "Permanently deletes your account. You'll be asked to confirm.",
    );
    act(() => row.props.onPress());
    expect(confirm).toHaveBeenCalledTimes(1);
    // Nothing is deleted until the prompt is confirmed.
    expect(state.signOut).not.toHaveBeenCalled();
    await act(async () => {
      confirm.mock.calls[0]![0].onDeleted();
    });
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("pushes each page as its own stack entry", () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    const tree = render(null, null);
    const row = tree.root.find(
      (node) =>
        node.props.label === "Notifications" &&
        typeof node.props.onPress === "function",
    );
    act(() => row.props.onPress());
    expect(push).toHaveBeenCalledWith({
      pathname: "/preferences",
      params: { page: "notifications" },
    });
  });

  it("says Notifications is off only while push is off on this phone", async () => {
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: false,
      status: "denied",
    });
    const off = render(null, null);
    await settle();
    const row = (tree: ReactTestRenderer) =>
      tree.root.find(
        (node) =>
          node.props.label === "Notifications" &&
          typeof node.props.onPress === "function",
      );
    expect(row(off).props.value).toBe("Off");

    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    const on = render(null, null);
    await settle();
    expect(row(on).props.value).toBeNull();
  });
});

/**
 * Inside a chapter every control takes the chapter's accent
 * (`spec/behavior/branding.md`, owner rule 2026-11-04), so Settings' switches
 * are the shared Toggle in the accent, never the platform's default or house
 * gold (components/toggle.tsx).
 */
describe("Settings switches", () => {
  it("paints every switch in the chapter's accent", async () => {
    // A read permission, so the push switch is drawn too: unread, its row
    // has no switch at all.
    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    const tree = render();
    const chat = render(null, "chat");
    await settle();
    const switches = [tree, chat].flatMap((page) =>
      page.root.findAll((node) => (node.type as unknown) === "Switch"),
    );

    // Notifications: push, quiet hours, then one per notification category
    // this member is shown (no permissions here, so not the officers' join
    // switch, nor the weekly recap, which goes to `members:view`), and the
    // Activity card's own switch (#5464). Chat: Play GIFs automatically,
    // then Read receipts (#5519).
    expect(pushSwitches(tree)).toHaveLength(1);
    expect(switches).toHaveLength(
      2 + NOTIFICATION_CATEGORIES.length - 2 + 1 + 2,
    );
    for (const node of switches) {
      expect(node.props.trackColor.true).toBe("#8E4EC6");
      expect(node.props.activeThumbColor).toBe("#FFFFFF");
    }
  });
});

/**
 * Settings states settings, not what they're for (the owner's Android test
 * feedback, 2026-11-04). The screen used to carry a two-line hint under every
 * category, a body-size sentence on quiet hours, and standing footnotes even
 * when there was nothing to report, where writing.md §1 asks for "the fewest
 * words that stay clear". A line stays only where it says what the control
 * can't: that a tap leaves the app, that a change reaches the whole chapter,
 * where a read-only value is changed, or what went wrong.
 */
describe("Settings copy", () => {
  // Search settings (2026-11-19): typing swaps the rows for the matches. A
  // match on a page opens that page with its row lit (#6032); one on the
  // first page is lit in place.
  it("finds a setting by another word, and opens its page", async () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    const tree = render(null, null);
    const search = tree.root.findByProps({
      accessibilityLabel: "Search settings",
    });
    act(() => search.props.onChangeText("dnd"));
    const text = screenText(tree);
    expect(text).toContain("Quiet hours");
    expect(text).toContain("Settings · Notifications");
    expect(text).not.toContain("Blocked members");
    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Quiet hours",
    );
    act(() => row.props.onPress());
    expect(push).toHaveBeenCalledWith(
      "/preferences?page=notifications&setting=quiet-hours",
    );
  });

  it("lights a match on the first page in place", () => {
    const tree = render(null, null);
    const search = tree.root.findByProps({
      accessibilityLabel: "Search settings",
    });
    act(() => search.props.onChangeText("unblock"));
    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Blocked members",
    );
    act(() => row.props.onPress());
    expect(
      tree.root.findAllByProps({ testID: "setting-lit-blocked" }),
    ).not.toHaveLength(0);
  });

  it("lights the row a search result's `setting` param names on its page", () => {
    vi.mocked(useLocalSearchParams).mockReturnValue({
      page: "notifications",
      setting: "quiet-hours",
    });
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <FrappThemeProvider>
          <SettingsScreen />
        </FrappThemeProvider>,
      );
    });
    mounted.push(tree);
    expect(
      tree.root.findAllByProps({ testID: "setting-lit-quiet-hours" }),
    ).not.toHaveLength(0);
  });

  it("draws each category switch with its one line, as web's (#6032)", () => {
    state.permissions = ["*"];
    const text = screenText(render());

    for (const category of NOTIFICATION_CATEGORIES) {
      expect(text).toContain(category.label);
      expect(text).toContain(category.description);
    }
  });

  // #4008: only the members sent "<Name> joined" get a switch for it.
  it("draws the join switch only for officers who are told about joins", () => {
    expect(screenText(render())).not.toContain("Someone joins the chapter");

    state.permissions = ["members:view", "members:invite"];
    expect(screenText(render())).toContain("Someone joins the chapter");
  });

  it("draws no Billing switch while dues is beta-off", () => {
    betaOff.keys = ["dues"];
    const text = screenText(render());

    expect(text).not.toContain("Billing");
    expect(text).toContain("Tasks");
  });

  it("holds the category switches, and says so, until a chapter is confirmed (#5104)", () => {
    const categorySwitches = (tree: ReactTestRenderer) =>
      tree.root.findAll(
        (node) =>
          (node.type as unknown) === "Switch" &&
          NOTIFICATION_CATEGORIES.some(
            (category) => category.label === node.props.accessibilityLabel,
          ),
      );

    const withChapter = render();
    expect(categorySwitches(withChapter).length).toBeGreaterThan(0);
    for (const node of categorySwitches(withChapter)) {
      expect(node.props.disabled).toBe(false);
    }

    state.chapterId = null;
    const noChapter = render();
    expect(categorySwitches(noChapter).length).toBeGreaterThan(0);
    for (const node of categorySwitches(noChapter)) {
      expect(node.props.disabled).toBe(true);
    }
    const text = screenText(noChapter);
    expect(text).toContain(
      "Category switches turn on once your chapter is confirmed.",
    );
    // A flip here was only ever kept on this device and then dropped, so
    // nothing may promise it syncs later.
    expect(text).not.toContain("sync");
  });

  it("says nothing about sync once the preferences are synced", () => {
    const text = screenText(render());

    expect(text).not.toContain("Synced with your account.");
  });

  it("scopes the announcements footnote to this screen, never promising delivery", () => {
    // A channel level or a block can still stop an announcement push
    // (spec/behavior/chat/README.md), so "always arrive" claimed too much.
    const text = screenText(render());

    expect(text).toContain("announcements can't be switched off here.");
    expect(text).not.toContain("always arrive");
  });

  it("shows the quiet-hours times only while quiet hours are on", () => {
    const off = render();
    expect(
      off.root.findAll((node) => (node.type as unknown) === "DateTimePicker"),
    ).toHaveLength(0);
    expect(screenText(off)).not.toContain("From");

    state.quietHoursEnabled = true;
    const on = render();
    expect(
      on.root.findAll((node) => (node.type as unknown) === "DateTimePicker"),
    ).toHaveLength(2);
    expect(screenText(on)).toContain("From");
    expect(screenText(on)).toContain("To");
  });

  it("has no Chat switch, and says where a chat is muted", () => {
    const tree = render();
    const labels = tree.root
      .findAll((node) => (node.type as unknown) === "Switch")
      .map((node) => node.props.accessibilityLabel);

    expect(labels).not.toContain("Chat");
    expect(screenText(tree)).toContain(
      "Mute a channel or DM from the chat itself",
    );
  });

  it("names the chat density on its row, which opens the density sheet", () => {
    densitySheet.present.mockClear();
    const tree = render(null, "chat");
    expect(screenText(tree)).toContain("Chat density");
    expect(screenText(tree)).toContain("Cozy");
    const row = tree.root.find(
      (node) =>
        node.props.accessibilityHint ===
          "Choose how tightly messages are drawn in chat." &&
        typeof node.props.onPress === "function",
    );
    act(() => row.props.onPress());
    expect(densitySheet.present).toHaveBeenCalled();
  });

  describe("the Frapp Intelligence switch", () => {
    const aiSwitch = (tree: ReactTestRenderer) =>
      tree.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Frapp Intelligence" &&
          typeof node.props.onValueChange === "function",
      );
    afterEach(() => {
      state.aiConsent = null;
      state.aiChapter = {
        ask: true,
        meeting_notes: false,
        chat_source: true,
        can_change: true,
        updated_at: null,
      };
    });

    it("isn't drawn where the server has no AI", () => {
      state.aiConsent = null;
      const tree = render(null, null);
      expect(aiSwitch(tree)).toHaveLength(0);
      expect(screenText(tree)).not.toContain("Frapp Intelligence");
    });

    it.each([
      ["yes" as const, true],
      ["no" as const, false],
      [null, false],
    ])("is on only for a member who said yes (%s)", (answer, on) => {
      state.aiConsent = { answer, sheet_changed: false };
      const tree = render(null, "ai");
      expect(aiSwitch(tree)[0].props.value).toBe(on);
      // What it does, never who it works with (Paul, 2026-11-17): the
      // companies are named on Meet Frapp Intelligence, where the yes is given.
      expect(screenText(tree)).toContain(FRAPP_AI_COPY.settingsCaption);
      expect(screenText(tree)).not.toMatch(/Anthropic|Google/);
    });

    it("has its own page, its title the product's name (#6032)", () => {
      state.aiConsent = { answer: "yes", sheet_changed: false };
      const text = screenText(render(null, "ai"));
      expect(text.startsWith("Settings\nFrapp Intelligence")).toBe(true);
      expect(text).not.toContain("Nudges on Activity");
    });

    it("links the privacy policy under the section, and says so there if it can't open", async () => {
      state.aiConsent = { answer: "yes", sheet_changed: false };
      const open = vi.mocked(WebBrowser.openBrowserAsync);
      open.mockClear();
      const tree = render(null, "ai");
      const link = tree.root.find(
        (node) =>
          node.props.accessibilityRole === "link" &&
          node.props.children === FRAPP_AI_COPY.privacyLink &&
          typeof node.props.onPress === "function",
      );
      open.mockRejectedValueOnce(new Error("already presenting"));
      await act(async () => {
        link.props.onPress();
      });
      expect(open).toHaveBeenCalledWith(PRIVACY_LINK.url);
      const text = screenText(tree);
      const error = text.indexOf("Privacy Policy couldn't be opened");
      expect(error).toBeGreaterThan(-1);
    });

    it("offers Chapter AI only to a member who sees the chapter's AI switches", () => {
      vi.mocked(useRouter().push).mockClear();
      state.aiConsent = { answer: "yes", sheet_changed: false };
      const chapterRow = (tree: ReactTestRenderer) =>
        tree.root.findAll(
          (node) =>
            node.props.label === AI_SETTINGS_COPY.chapterRow &&
            typeof node.props.onPress === "function",
        );
      state.permissions = [];
      expect(chapterRow(render(null, "ai"))).toHaveLength(0);
      // A roles manager opens Chapter settings for Roles, but web's AI tab
      // is `chapter-config:view`'s, so neither shows them the switches.
      state.permissions = ["roles:manage"];
      expect(chapterRow(render(null, "ai"))).toHaveLength(0);

      state.permissions = ["chapter-config:view"];
      const [row] = chapterRow(render(null, "ai"));
      expect(row.props.value).toBe("2 on");
      act(() => row.props.onPress());
      // Straight to the AI screen, not the top of Chapter settings (#6028).
      expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith("/chapter-ai");
    });

    it("counts only the chapter's AI features that work", () => {
      state.aiConsent = { answer: "yes", sheet_changed: false };
      state.permissions = ["chapter-config:view"];
      // Include channel messages left on under an Ask that is off does
      // nothing, so it isn't counted.
      state.aiChapter = {
        ask: false,
        meeting_notes: false,
        chat_source: true,
        can_change: true,
        updated_at: null,
      };
      const row = render(null, "ai").root.find(
        (node) =>
          node.props.label === AI_SETTINGS_COPY.chapterRow &&
          typeof node.props.onPress === "function",
      );
      expect(row.props.value).toBe("0 on");
    });

    it("offers Read receipts under Chat, and turns them off (#5519)", () => {
      const receiptsSwitch = (tree: ReactTestRenderer) =>
        tree.root.findAll(
          (node) =>
            node.props.accessibilityLabel === "Read receipts" &&
            typeof node.props.onValueChange === "function",
        );
      state.readReceipts = { enabled: true, ready: true, failed: false };
      state.setReadReceipts.mockClear();
      const tree = render(null, "chat");
      const text = screenText(tree);
      expect(text.indexOf("Read receipts")).toBeGreaterThan(
        text.indexOf("Chat density"),
      );
      const [toggle] = receiptsSwitch(tree);
      expect(toggle!.props.value).toBe(true);
      act(() => toggle!.props.onValueChange(false));
      expect(state.setReadReceipts).toHaveBeenCalledWith(false);

      // Not drawn until settings answer, so it never flips under a thumb.
      state.readReceipts = { enabled: false, ready: false, failed: false };
      expect(receiptsSwitch(render(null, "chat"))).toHaveLength(0);

      // A failed save says so under the section.
      state.readReceipts = { enabled: true, ready: true, failed: true };
      expect(screenText(render(null, "chat"))).toContain(
        "Couldn't change read receipts",
      );
      state.readReceipts = { enabled: true, ready: true, failed: false };
    });

    it("offers Play GIFs automatically under Chat, on by default, and turns it off and on", () => {
      const gifSwitch = (tree: ReactTestRenderer) =>
        tree.root.findAll(
          (node) =>
            node.props.accessibilityLabel === "Play GIFs automatically" &&
            typeof node.props.onValueChange === "function",
        );
      state.autoplayGifs = { enabled: true, ready: true, failed: false };
      state.setAutoplayGifs.mockClear();
      const tree = render(null, "chat");
      const text = screenText(tree);
      // Between how the thread draws and Direct messages.
      expect(text.indexOf("GIFs")).toBeGreaterThan(
        text.indexOf("Chat density"),
      );
      expect(text.indexOf("Play GIFs automatically")).toBeLessThan(
        text.indexOf("Read receipts"),
      );
      const [toggle] = gifSwitch(tree);
      expect(toggle!.props.value).toBe(true);
      act(() => toggle!.props.onValueChange(false));
      expect(state.setAutoplayGifs).toHaveBeenCalledWith(false);

      // Off, it shows off and turns back on.
      state.autoplayGifs = { enabled: false, ready: true, failed: false };
      const [off] = gifSwitch(render(null, "chat"));
      expect(off!.props.value).toBe(false);
      act(() => off!.props.onValueChange(true));
      expect(state.setAutoplayGifs).toHaveBeenCalledWith(true);

      // Not drawn until settings answer; a failed save says so.
      state.autoplayGifs = { enabled: true, ready: false, failed: false };
      expect(gifSwitch(render(null, "chat"))).toHaveLength(0);
      state.autoplayGifs = { enabled: true, ready: true, failed: true };
      expect(screenText(render(null, "chat"))).toContain(
        "Couldn't change Play GIFs automatically",
      );
      state.autoplayGifs = { enabled: true, ready: true, failed: false };
    });

    it("offers the nudge switch to every member, AI or not (#5464)", () => {
      const nudgeSwitch = (tree: ReactTestRenderer) =>
        tree.root.findAll(
          (node) =>
            node.props.accessibilityLabel === "Nudges on Activity" &&
            typeof node.props.onValueChange === "function",
        );
      // The card shows without AI, so the switch does too.
      state.aiConsent = { answer: "no", sheet_changed: false };
      expect(nudgeSwitch(render()).length).toBeGreaterThan(0);

      state.aiConsent = { answer: "yes", sheet_changed: false };
      state.setNudges.mockClear();
      const [toggle] = nudgeSwitch(render());
      expect(toggle.props.value).toBe(true);
      act(() => toggle.props.onValueChange(false));
      expect(state.setNudges).toHaveBeenCalledWith(false);
    });

    it("opens Meet Frapp Intelligence to turn it on, so the yes is given there", () => {
      aiSheet.present.mockClear();
      aiNotNow.mockClear();
      state.aiConsent = { answer: "no", sheet_changed: false };
      const tree = render(null, "ai");
      act(() => aiSwitch(tree)[0].props.onValueChange(true));
      expect(aiSheet.present).toHaveBeenCalled();
      expect(aiNotNow).not.toHaveBeenCalled();
    });

    it("turns it off at once", () => {
      aiNotNow.mockClear();
      state.aiConsent = { answer: "yes", sheet_changed: false };
      const tree = render(null, "ai");
      act(() => aiSwitch(tree)[0].props.onValueChange(false));
      expect(aiNotNow).toHaveBeenCalledTimes(1);
    });
  });

  it("marks the What's new row while another device showed the newest entry first (#4043)", async () => {
    const whatsNewRow = (tree: ReactTestRenderer) =>
      tree.root.find(
        (node) =>
          node.props.accessibilityHint ===
            "Shows the latest changes to the app." &&
          typeof node.props.onPress === "function",
      );
    const plain = render(null, null);
    expect(whatsNewRow(plain).props.accessibilityValue).toBeUndefined();
    await act(async () => {
      await markWhatsNewQuiet("2026-11-10#1");
    });
    expect(whatsNewRow(plain).props.accessibilityValue).toBe("New");
    await act(async () => {
      await markWhatsNewRead("2026-11-10#1");
    });
    expect(whatsNewRow(plain).props.accessibilityValue).toBeUndefined();
  });

  it("names the chapter-wide chat level on its own row (#3840)", () => {
    // Found by the row's own props: the sheet behind it also draws "Chat
    // messages" and "Each channel's default", so screen text alone would pass with the
    // row deleted.
    const row = render().root.find(
      (node) =>
        node.props.label === "Chat messages" &&
        node.props.value === "Each channel's default" &&
        typeof node.props.onPress === "function",
    );
    expect(row.props.disabled).toBe(false);
  });

  it("leaves the chapter's side to Chapter settings (#4074)", () => {
    // Even for the President: the accent, chat background and study zones
    // moved to Chapter settings.
    state.permissions = ["*"];
    const text = screenText(render(null, null));
    expect(text).not.toContain("Chapter accent");
    expect(text).not.toContain("Chat background");
    expect(text).not.toContain("Study zones");
  });
});

/**
 * The push row is the drawn switch, on only when the OS will show a push. A
 * tap asks the OS while a prompt can still help, and opens the OS settings
 * when it can't, or to turn push off. Turning push on used to mean More, then
 * Settings, then Notifications, then the phone's settings on every tap (the
 * owner's Android test feedback, 2026-11-04).
 */
describe("Settings push switch", () => {
  it("asks the OS when it hasn't asked yet, then shows the answer", async () => {
    let granted = false;
    state.getPushPermission = async () => ({
      granted,
      canAskAgain: !granted,
      status: granted ? "granted" : "undetermined",
    });
    state.requestPushPermission.mockImplementation(async () => {
      granted = true;
      return true;
    });
    const tree = render();
    await settle();

    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications",
    );
    // A tap that asks needs no line: the switch moving says it.
    expect(screenText(tree)).not.toContain("in your phone's settings.");

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(primerWrites()).toEqual(["accepted"]);
    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(state.openSettings).not.toHaveBeenCalled();
    expect(pushSwitch(tree).props.value).toBe(true);
    expect(screenText(tree)).toContain("Turn off in your phone's settings.");
  });

  it("records the primer decision before it shows the OS prompt", async () => {
    // So an app killed while the prompt is up still counts as asked, and the
    // onboarding step isn't offered again with a "Turn on" the OS would ignore.
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: true,
      status: "undetermined",
    });
    const tree = render();
    await settle();

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    const setItem = vi.mocked(AsyncStorage.setItem);
    const record = setItem.mock.calls.findIndex(
      ([key, value]) => key === PUSH_PRIMER_STORAGE_KEY && value === "accepted",
    );
    expect(record).toBeGreaterThanOrEqual(0);
    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(setItem.mock.invocationCallOrder[record]).toBeLessThan(
      state.requestPushPermission.mock.invocationCallOrder[0],
    );
  });

  it.each([
    [true, "allowed"],
    [false, "denied"],
  ])(
    "records the OS answer (%s) as push-prompt-answered from settings",
    async (granted, answer) => {
      state.getPushPermission = async () => ({
        granted: false,
        canAskAgain: true,
        status: "undetermined",
      });
      state.requestPushPermission.mockResolvedValue(granted);
      const track = vi.fn();
      const tree = render(track);
      await settle();

      act(() => pushSwitch(tree).props.onValueChange(true));
      await settle();

      expect(track).toHaveBeenCalledTimes(1);
      expect(track).toHaveBeenCalledWith("push-prompt-answered", {
        answer,
        surface: "settings",
      });
    },
  );

  it("stays off after the member denies the OS prompt, and says where to turn it on", async () => {
    let asked = false;
    state.getPushPermission = async () =>
      asked
        ? { granted: false, canAskAgain: false, status: "denied" }
        : { granted: false, canAskAgain: true, status: "undetermined" };
    state.requestPushPermission.mockImplementation(async () => {
      asked = true;
      return false;
    });
    const tree = render();
    await settle();

    expect(screenText(tree)).not.toContain("Turn on in your phone's settings.");
    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(state.openSettings).not.toHaveBeenCalled();
    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn on in your phone's settings",
    );
    expect(screenText(tree)).toContain("Turn on in your phone's settings.");
  });

  it("asks on Android 13+ after a first Don't Allow, where the OS still will", async () => {
    // On Android 13+ one "Don't allow" reads `status: "denied"` while
    // `canAskAgain` stays true until a second one (expo-modules-core's
    // `PermissionsService.kt`). The OS still shows its prompt then, so the
    // tap must ask rather than key on `status`.
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: true,
      status: "denied",
    });
    const tree = render();
    await settle();

    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications",
    );
    expect(screenText(tree)).not.toContain("Turn on in your phone's settings.");

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(primerWrites()).toEqual(["accepted"]);
    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(state.openSettings).not.toHaveBeenCalled();
  });

  it("asks once when a second tap lands while the OS prompt is up", async () => {
    // The first tap's permission read settles and its request stays pending,
    // which is the OS prompt on screen. Only then does the second tap land.
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: true,
      status: "undetermined",
    });
    let answer!: (granted: boolean) => void;
    state.requestPushPermission.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    const tree = render();
    await settle();

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();
    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(primerWrites()).toEqual(["accepted"]);
    expect(state.openSettings).not.toHaveBeenCalled();

    answer(false);
    await settle();
    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(state.openSettings).not.toHaveBeenCalled();
  });

  it("asks once when a quick double tap lands before the permission read settles", async () => {
    // Both taps arrive in one frame, while the first tap is still reading the
    // permission, so the guard has to be taken before that read.
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: true,
      status: "undetermined",
    });
    state.requestPushPermission.mockImplementation(
      () => new Promise<boolean>(() => undefined),
    );
    const tree = render();
    await settle();

    act(() => {
      pushSwitch(tree).props.onValueChange(true);
      pushSwitch(tree).props.onValueChange(true);
    });
    await settle();

    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(primerWrites()).toEqual(["accepted"]);
    expect(state.openSettings).not.toHaveBeenCalled();
  });

  it("re-reads the channel when the app comes back from the OS settings", async () => {
    // The member switches the app's channel off in the phone's settings and
    // returns: the foreground re-read is the only thing that sees it.
    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    // The stub's listener is typed without arguments; the screen passes the
    // event name and its callback.
    const calls = vi.mocked(reactNativeStub.AppState.addEventListener).mock
      .calls as unknown as Array<[string, (next: string) => void]>;
    const before = calls.length;
    const tree = render();
    await settle();
    expect(pushSwitch(tree).props.value).toBe(true);

    const onChange = calls
      .slice(before)
      .find(([event]) => event === "change")?.[1];
    expect(onChange).toBeDefined();

    state.isPushChannelBlocked = async () => true;
    act(() => onChange?.("active"));
    await settle();

    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn on in your phone's settings",
    );
  });

  it("reads off on Android 13+ when the permission is granted but the app's notifications are blocked", async () => {
    // expo-notifications 57 sets `granted` from POST_NOTIFICATIONS alone and
    // reports the blocked app only in `status`. No prompt can fix that state
    // (Android answers the request at once), so a tap opens the OS settings.
    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "denied",
    });
    const track = vi.fn();
    const tree = render(track);
    await settle();

    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn on in your phone's settings",
    );
    expect(screenText(tree)).toContain("Turn on in your phone's settings.");

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).not.toHaveBeenCalled();
    expect(primerWrites()).toEqual([]);
    expect(state.openSettings).toHaveBeenCalledTimes(1);
    // Opening the OS settings answers no prompt.
    expect(track).not.toHaveBeenCalled();
  });

  it("reads off on Android when the app's channel is switched off, though the permission is granted", async () => {
    // Turning off the "Chapter notifications" category leaves the permission
    // reading granted, and that channel is where the API's pushes show. No
    // prompt turns a channel back on, so a tap opens the OS settings.
    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    state.isPushChannelBlocked = async () => true;
    const tree = render();
    await settle();

    expect(pushSwitch(tree).props.value).toBe(false);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn on in your phone's settings",
    );
    expect(screenText(tree)).toContain("Turn on in your phone's settings.");

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).not.toHaveBeenCalled();
    expect(primerWrites()).toEqual([]);
    expect(state.openSettings).toHaveBeenCalledTimes(1);
  });

  it("opens the OS settings rather than asking while the app's channel is switched off", async () => {
    // A grant would leave the channel off and the switch with it.
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: true,
      status: "denied",
    });
    state.isPushChannelBlocked = async () => true;
    const tree = render();
    await settle();

    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).not.toHaveBeenCalled();
    expect(state.openSettings).toHaveBeenCalledTimes(1);
  });

  it("opens the OS settings once the OS won't ask again", async () => {
    state.getPushPermission = async () => ({
      granted: false,
      canAskAgain: false,
      status: "denied",
    });
    const tree = render();
    await settle();

    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn on in your phone's settings",
    );
    act(() => pushSwitch(tree).props.onValueChange(true));
    await settle();

    expect(state.requestPushPermission).not.toHaveBeenCalled();
    expect(state.openSettings).toHaveBeenCalledTimes(1);
  });

  it("sends a member turning push off to the OS settings", async () => {
    state.getPushPermission = async () => ({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    const tree = render();
    await settle();

    expect(pushSwitch(tree).props.value).toBe(true);
    expect(pushSwitch(tree).props.accessibilityLabel).toBe(
      "Push notifications, turn off in your phone's settings",
    );
    // A sighted member is told too: the switch snaps back and the phone's
    // settings open, which nothing else on screen would explain.
    expect(screenText(tree)).toContain(
      "Push notifications\nTurn off in your phone's settings.",
    );
    act(() => pushSwitch(tree).props.onValueChange(false));
    await settle();

    expect(state.requestPushPermission).not.toHaveBeenCalled();
    expect(state.openSettings).toHaveBeenCalledTimes(1);
  });

  it("draws no switch until the permission has been read", () => {
    const tree = render();

    expect(pushSwitches(tree)).toHaveLength(0);
  });

  it("keeps a row that acts on a tap while the permission is unread", async () => {
    // The mount read never answers; the tap's own reads do.
    let reads = 0;
    let granted = false;
    state.getPushPermission = () => {
      reads += 1;
      if (reads === 1) return new Promise(() => undefined);
      return Promise.resolve({
        granted,
        canAskAgain: !granted,
        status: granted ? "granted" : "undetermined",
      });
    };
    state.requestPushPermission.mockImplementation(async () => {
      granted = true;
      return true;
    });
    const tree = render();
    await settle();

    const row = pushFallbackRow(tree);
    expect(row.props.accessibilityValue).toEqual({ text: "—" });
    act(() => row.props.onPress());
    await settle();

    expect(state.requestPushPermission).toHaveBeenCalledTimes(1);
    expect(pushSwitch(tree).props.value).toBe(true);
  });

  it("opens the OS settings when the permission can't be read, without an unhandled rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      state.getPushPermission = () => Promise.reject(new Error("unreadable"));
      const tree = render();
      await settle();

      expect(pushSwitches(tree)).toHaveLength(0);
      act(() => pushFallbackRow(tree).props.onPress());
      await settle();
      // Unhandled rejections are reported after the microtasks drain.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(state.requestPushPermission).not.toHaveBeenCalled();
      expect(state.openSettings).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("states why in a build that can't push, with nothing to tap", async () => {
    state.pushReason = "Notifications need the installed Frapp build.";
    const tree = render();
    await settle();

    const text = screenText(tree);
    expect(text).toContain("Unavailable");
    expect(text).toContain("Notifications need the installed Frapp build.");
    expect(pushSwitches(tree)).toHaveLength(0);
    expect(
      tree.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Push notifications",
      ),
    ).toHaveLength(0);
  });
});
