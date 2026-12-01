/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FrappThemeProvider } from "@/lib/theme";
import { signetDarkTokens } from "@repo/theme/signet";
import { drawnText } from "@/test/screen-text";

const device = vi.hoisted(() => ({ bottomInset: 0 }));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: "SafeAreaProvider",
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({
    top: 0,
    right: 0,
    bottom: device.bottomInset,
    left: 0,
  }),
}));
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#F4CB63" }),
}));
vi.mock("@/lib/haptics", () => ({ selectionHaptic: vi.fn() }));
// Activity's tab carries the needs-you count (#4610).
const activity = vi.hoisted(() => ({
  data: undefined as
    { needs_you_count: number; unavailable: string[] } | undefined,
}));
const rereadOnTab = vi.hoisted(() => vi.fn());
vi.mock("@/lib/activity/use-activity-reread", () => ({
  useActivityRereadOnTab: rereadOnTab,
}));
// The open tenant's kind (#5933): a chapter unless a case makes it a council.
const tenant = vi.hoisted(() => ({ council: false }));
vi.mock("@/lib/tenant-kind", () => ({
  useTenantKind: () => (tenant.council ? "council" : "chapter"),
  useIsCouncil: () => tenant.council,
  useServesChapterFeatures: () => !tenant.council,
}));
const activityReads = vi.hoisted(() => ({ options: [] as unknown[] }));
vi.mock("@repo/hooks", async (importOriginal) => {
  const { activityCountChip } =
    await importOriginal<typeof import("@repo/hooks")>();
  return {
    // The real rule over a stubbed read; the kept copy has its own spec
    // (`packages/hooks/src/use-activity.spec.tsx`, #6061).
    useActivityCountChip: (options?: { enabled?: boolean }) => {
      activityReads.options.push(options);
      return activityCountChip(
        (options?.enabled === false ? undefined : activity.data) as Parameters<
          typeof activityCountChip
        >[0],
      );
    },
  };
});
// Both chat marks have their own spec (`lib/chat/tab-unread.spec.tsx`); the
// bar only draws and names them (#5310, #6469).
const unreadConversations = vi.hoisted(() => ({ count: 0 }));
const channelMark = vi.hoisted(() => ({
  value: null as
    { kind: "mentions"; count: number } | { kind: "unread" } | null,
}));
vi.mock("@/lib/chat/tab-unread", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/tab-unread")>()),
  useTabUnread: () => ({
    conversations: unreadConversations.count,
    channels: channelMark.value,
  }),
}));

// The You tab's avatar has its own spec (`you-tab-avatar.spec.tsx`); the bar
// only reads the picked status to name it.
const ownStatus = vi.hoisted(() => ({
  value: { status: "online" } as { status: string } | null,
}));
vi.mock("@/lib/account/own-status", () => ({
  useOwnStatus: () => ownStatus.value,
}));

const quick = vi.hoisted(() => ({
  ask: vi.fn(),
  hasAsk: false,
  run: vi.fn(),
  save: vi.fn(),
  ready: true,
  notice: null as string | null,
}));
vi.mock("@/components/quick-actions/use-quick-actions", () => ({
  useQuickActions: () => ({
    shown: ["message", "study"],
    available: ["message", "study"],
    save: quick.save,
    ready: quick.ready,
  }),
}));
vi.mock("@/components/quick-actions/quick-actions-host", () => ({
  useQuickActionsHost: () => ({
    run: quick.run,
    ask: quick.ask,
    sheets: null,
    notice: quick.notice,
  }),
}));
// Whether this member has Ask is the server's answer (`useAiSurfaces`).
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({
    available: quick.hasAsk,
    ask: quick.hasAsk,
    meetingNotes: false,
    ready: true,
  }),
}));
// The panel has its own spec; here it only has to be there or not.
vi.mock("@/components/quick-actions/quick-actions-panel", () => ({
  QuickActionsPanel: "QuickActionsPanel",
}));

import { BackHandler } from "react-native";
import { GlassTabBar } from "./glass-tab-bar";

type Node = ReactTestRenderer["root"];
type Route = { key: string; name: string; params?: object };

const ROUTES: Route[] = [
  { key: "index-1", name: "index" },
  { key: "activity-1", name: "activity" },
  { key: "messages-1", name: "messages" },
  { key: "you-1", name: "you" },
];
const TITLES: Record<string, string> = {
  index: "Chat",
  activity: "Activity",
  messages: "Messages",
  you: "You",
};

const navigation = {
  emit: vi.fn(() => ({ defaultPrevented: false })),
  navigate: vi.fn(),
};

beforeEach(() => {
  navigation.emit.mockClear();
  navigation.navigate.mockClear();
  quick.run.mockReset();
  quick.ready = true;
  quick.notice = null;
  quick.hasAsk = false;
  quick.ask.mockClear();
  activity.data = undefined;
  activityReads.options = [];
  tenant.council = false;
  device.bottomInset = 0;
  vi.mocked(BackHandler.addEventListener).mockClear();
});

/** Android's back, as the bar's latest listener answers it. */
function pressBack(): boolean {
  const calls = vi.mocked(BackHandler.addEventListener).mock.calls;
  const handler = calls[calls.length - 1][1] as () => boolean;
  let handled = false;
  act(() => {
    handled = handler();
  });
  return handled;
}

function element(focused: string) {
  const descriptors = Object.fromEntries(
    ROUTES.map((route) => [
      route.key,
      {
        options: {
          title: TITLES[route.name],
          tabBarIcon: () => null,
        },
      },
    ]),
  );
  const props = {
    state: {
      index: ROUTES.findIndex((r) => r.name === focused),
      routes: ROUTES,
    },
    descriptors,
    navigation,
  } as unknown as Parameters<typeof GlassTabBar>[0];
  return (
    <FrappThemeProvider>
      <GlassTabBar {...props} />
    </FrappThemeProvider>
  );
}

function render(focused = "index"): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element(focused));
  });
  return tree;
}

const pressables = (root: Node) =>
  root.findAll((node) => (node.type as unknown) === "Pressable");
const byLabel = (root: Node, label: string) =>
  pressables(root).find((node) => node.props.accessibilityLabel === label);
const plus = (root: Node) =>
  pressables(root).find(
    (node) => node.props.accessibilityState?.expanded !== undefined,
  );
const panel = (root: Node) =>
  root.findAll((node) => (node.type as unknown) === "QuickActionsPanel")[0];
const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const pill = (root: Node) =>
  root.findAll(
    (node) =>
      ["View", "Animated.View"].includes(node.type as unknown as string) &&
      node.props.accessibilityRole === "tablist",
  )[0];

describe("the bar (#3344)", () => {
  it("floats the 62pt pill above the inset, tucked 8pt into it", () => {
    device.bottomInset = 34;
    const style = flat(pill(render().root).props.style);
    expect(style.height).toBe(62);
    expect(style.bottom).toBe(34 - 8);
    expect(style.borderRadius).toBe(31);
    expect(style.left).toBe(14);
    // Leaves room for the 62pt + and the 10pt gap beside it.
    expect(style.width).toBe(402 - 14 - (14 + 62 + 10));
  });

  it("rounds the glass itself, not only its frame", () => {
    // GlassSurface clips to the radius in its own style.
    const [glass] = pill(render().root).findAll(
      (node) =>
        typeof node.type === "string" && node.props.testID === "glass-surface",
    );
    expect(flat(glass.props.style).borderRadius).toBe(31);
  });

  it("keeps 12pt off the edge where there is no inset", () => {
    expect(flat(pill(render().root).props.style).bottom).toBe(12);
  });

  it("names a picked status on the You tab, and says nothing of Online (#3839)", () => {
    const youLabel = () =>
      pressables(render("messages").root).find(
        (node) =>
          node.props.accessibilityRole === "tab" &&
          node.props.testID === "tab-you",
      )!.props.accessibilityLabel;
    expect(youLabel()).toBe("You");
    ownStatus.value = { status: "dnd" };
    try {
      expect(youLabel()).toBe("You, Do Not Disturb");
    } finally {
      ownStatus.value = { status: "online" };
    }
  });

  it("draws the four tabs in order, the focused one selected", () => {
    const tabs = pressables(render("messages").root).filter(
      (node) => node.props.accessibilityRole === "tab",
    );
    expect(tabs.map((tab) => tab.props.accessibilityLabel)).toEqual([
      "Chat",
      "Activity",
      "Messages",
      "You",
    ]);
    expect(tabs.map((tab) => tab.props.accessibilityState.selected)).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it("puts the needs-you count on Activity's tab, and only while something waits", () => {
    const badge = (tree: ReactTestRenderer) =>
      tree.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "tab-activity-badge",
      );
    expect(badge(render())).toHaveLength(0);

    activity.data = { needs_you_count: 0, unavailable: [] };
    expect(badge(render())).toHaveLength(0);

    activity.data = { needs_you_count: 8, unavailable: [] };
    const tree = render();
    expect(badge(tree)).toHaveLength(1);
    expect(byLabel(tree.root, "Activity, 8 waiting on you")).toBeDefined();

    // A section the server couldn't read: at least, never a false total.
    activity.data = { needs_you_count: 2, unavailable: ["polls"] };
    expect(
      byLabel(render().root, "Activity, at least 2 waiting on you"),
    ).toBeDefined();
  });

  it("reads no Activity count in a council, whose Activity tab is its home (#5933)", () => {
    tenant.council = true;
    activity.data = { needs_you_count: 8, unavailable: [] };
    const tree = render();
    expect(activityReads.options.at(-1)).toEqual({ enabled: false });
    expect(
      tree.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "tab-activity-badge",
      ),
    ).toHaveLength(0);
  });

  // #5310: Messages took the third slot from Calendar, with the count the
  // Messages door on Chat home carried, in mention red.
  it("puts the unread conversations on Messages' tab, in mention red, and says them", () => {
    const badge = (tree: ReactTestRenderer) =>
      tree.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "tab-messages-badge",
      );
    unreadConversations.count = 0;
    let tree = render();
    expect(badge(tree)).toHaveLength(0);
    expect(byLabel(tree.root, "Messages")).toBeDefined();

    unreadConversations.count = 2;
    try {
      tree = render();
      const [pill] = badge(tree);
      expect(pill).toBeDefined();
      expect(flat(pill!.props.style).backgroundColor).toBe(
        signetDarkTokens.color.semantic.mention,
      );
      expect(
        byLabel(tree.root, "Messages, 2 unread conversations"),
      ).toBeDefined();
      unreadConversations.count = 1;
      expect(
        byLabel(render().root, "Messages, 1 unread conversation"),
      ).toBeDefined();
    } finally {
      unreadConversations.count = 0;
    }
  });

  // #6469: Chat's tab marks unread channel messages, a dot for plain unread
  // and a mention-red count for mentions.
  it("marks Chat's tab with a dot for unread, a red count for mentions, and says it", () => {
    // Every mark in the bar, so a mark drawn under another tab too shows up.
    const find = (tree: ReactTestRenderer, id: string) =>
      tree.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      );
    // The tab a mark is drawn in.
    const tabOf = (node: Node): string | undefined => {
      for (let at: Node | null = node; at; at = at.parent) {
        if (
          typeof at.props.testID === "string" &&
          at.props.testID.startsWith("tab-") &&
          (at.type as unknown) === "Pressable"
        ) {
          return at.props.testID;
        }
      }
      return undefined;
    };
    try {
      channelMark.value = null;
      let tree = render("activity");
      expect(find(tree, "tab-chat-dot")).toHaveLength(0);
      expect(find(tree, "tab-chat-badge")).toHaveLength(0);
      expect(byLabel(tree.root, "Chat")).toBeDefined();

      channelMark.value = { kind: "unread" };
      tree = render("activity");
      const dots = find(tree, "tab-chat-dot");
      expect(dots).toHaveLength(1);
      const [dot] = dots;
      expect(tabOf(dot!)).toBe("tab-index");
      expect(flat(dot!.props.style).backgroundColor).toBe(
        signetDarkTokens.color.text.foreground,
      );
      expect(find(tree, "tab-chat-badge")).toHaveLength(0);
      expect(byLabel(tree.root, "Chat, unread messages")).toBeDefined();

      channelMark.value = { kind: "mentions", count: 2 };
      tree = render("activity");
      const pills = find(tree, "tab-chat-badge");
      expect(pills).toHaveLength(1);
      const [pill] = pills;
      expect(tabOf(pill!)).toBe("tab-index");
      expect(flat(pill!.props.style).backgroundColor).toBe(
        signetDarkTokens.color.semantic.mention,
      );
      expect(drawnText(pill!)).toBe("2");
      expect(find(tree, "tab-chat-dot")).toHaveLength(0);
      expect(byLabel(tree.root, "Chat, 2 mentions")).toBeDefined();

      channelMark.value = { kind: "mentions", count: 120 };
      expect(drawnText(find(render(), "tab-chat-badge")[0]!)).toBe("99+");
    } finally {
      channelMark.value = null;
    }
  });

  it("caps the Messages count at 99+", () => {
    const shown = (count: number) => {
      unreadConversations.count = count;
      const [pill] = render().root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "tab-messages-badge",
      );
      return drawnText(pill!);
    };
    try {
      expect(shown(99)).toBe("99");
      expect(shown(100)).toBe("99+");
    } finally {
      unreadConversations.count = 0;
    }
  });

  it("holds the badge's count fresh, leaving Activity's own re-read to it", () => {
    // The hook itself is pinned in `use-activity-reread.spec.tsx`.
    rereadOnTab.mockClear();
    render("messages");
    expect(rereadOnTab).toHaveBeenLastCalledWith("messages-1", false);
    render("activity");
    expect(rereadOnTab).toHaveBeenLastCalledWith("activity-1", true);
  });

  it("goes to a tab on press, unless the press was taken", () => {
    const tree = render();
    act(() => byLabel(tree.root, "Activity")!.props.onPress());
    expect(navigation.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "tabPress", target: "activity-1" }),
    );
    expect(navigation.navigate).toHaveBeenCalledWith("activity", undefined);

    navigation.navigate.mockClear();
    act(() => byLabel(tree.root, "Chat")!.props.onPress());
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});

describe("the +", () => {
  it("opens the panel, then closes it as an X", () => {
    const tree = render();
    expect(panel(tree.root)).toBeUndefined();

    act(() => plus(tree.root)!.props.onPress());
    expect(panel(tree.root).props.editing).toBe(false);
    expect(plus(tree.root)!.props.accessibilityLabel).toBe("Close New");

    act(() => plus(tree.root)!.props.onPress());
    expect(panel(tree.root)).toBeUndefined();
  });

  it("goes straight to editing on a hold", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onLongPress());
    expect(panel(tree.root).props.editing).toBe(true);
  });

  it("holds the + while open to start editing", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    act(() => plus(tree.root)!.props.onLongPress());
    expect(panel(tree.root).props.editing).toBe(true);
  });

  it("offers no editing until the member's role is in hand", () => {
    quick.ready = false;
    const tree = render();
    act(() => plus(tree.root)!.props.onLongPress());
    expect(panel(tree.root).props.editing).toBe(false);
    expect(panel(tree.root).props.canEdit).toBe(false);
  });

  it("leaves editing on Android's back, then closes", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onLongPress());
    expect(pressBack()).toBe(true);
    expect(panel(tree.root).props.editing).toBe(false);
    expect(pressBack()).toBe(true);
    expect(panel(tree.root)).toBeUndefined();
  });

  it("leaves editing on the screen reader's escape, then closes", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onLongPress());
    const container = () =>
      tree.root.findAll(
        (node) =>
          (node.type as unknown) === "Animated.View" &&
          typeof node.props.onAccessibilityEscape === "function",
      )[0];
    // Not modal: VoiceOver can still reach the X and the scrim.
    expect(container().props.accessibilityViewIsModal).toBeUndefined();
    act(() => container().props.onAccessibilityEscape());
    expect(panel(tree.root).props.editing).toBe(false);
    act(() => container().props.onAccessibilityEscape());
    expect(panel(tree.root)).toBeUndefined();
  });

  it("closes on the scrim", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    const scrim = pressables(tree.root).find(
      (node) =>
        node.props.accessibilityLabel === "Close New" &&
        node.props.accessibilityState === undefined,
    );
    act(() => scrim!.props.onPress());
    expect(panel(tree.root)).toBeUndefined();
  });

  it("closes the panel and runs the action picked", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    act(() => panel(tree.root).props.onRun("study"));
    expect(quick.run).toHaveBeenCalledWith("study");
    expect(panel(tree.root)).toBeUndefined();
  });

  it("closes when the member moves to another screen", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    act(() => tree.update(element("messages")));
    expect(panel(tree.root)).toBeUndefined();
    // And stays closed on the way back.
    act(() => tree.update(element("index")));
    expect(panel(tree.root)).toBeUndefined();
  });
});

/**
 * The + is New (#5983; Paul, 2026-11-24, decision 2 on #5943): its panel
 * leads with Frapp Intelligence for a member who has Ask, and no bar sits
 * above the tabs.
 */
describe("Frapp Intelligence", () => {
  it("leads the + panel for a member who has Ask, and closes it as it opens the conversation", () => {
    quick.hasAsk = true;
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    const onAsk = panel(tree.root).props.onAsk as () => void;
    expect(onAsk).toBeInstanceOf(Function);
    act(() => onAsk());
    expect(quick.ask).toHaveBeenCalledTimes(1);
    expect(panel(tree.root)).toBeUndefined();
  });

  it("names Frapp Intelligence in the +'s hint only for a member who has Ask", () => {
    const hint = () => plus(render().root)!.props.accessibilityHint as string;
    expect(hint()).toBe("Opens shortcuts to create and log things.");
    quick.hasAsk = true;
    expect(hint()).toBe(
      "Opens Frapp Intelligence and shortcuts to create and log things.",
    );
  });

  it("is not in the panel for a member without Ask", () => {
    const tree = render();
    act(() => plus(tree.root)!.props.onPress());
    expect(panel(tree.root).props.onAsk).toBeUndefined();
  });

  it("draws no bar above the tabs, on any tab", () => {
    quick.hasAsk = true;
    for (const tab of ["index", "activity", "messages", "you"]) {
      const tree = render(tab);
      expect(
        tree.root.findAll((node) => node.props.testID === "ask-bar"),
      ).toHaveLength(0);
      expect(drawnText(tree.root)).not.toContain("What do you need?");
      act(() => tree.unmount());
    }
  });
});

describe("a confirmation", () => {
  /** How far off the bottom edge the confirmation's row is placed. */
  const noticeBottom = (root: Node): number => {
    let node: Node | null = root
      .findAll((candidate) => (candidate.type as unknown) === "Text")
      .find((text) => text.props.children === "Assigned to Sam Rivera.")!;
    while (node && flat(node.props.style).bottom === undefined) {
      node = node.parent;
    }
    return flat(node!.props.style).bottom as number;
  };

  it("sits just above the tab bar, whether or not the member has Ask", () => {
    quick.notice = "Assigned to Sam Rivera.";
    const without = noticeBottom(render().root);
    quick.hasAsk = true;
    // The tab bar's top edge, plus the gap a notice keeps.
    expect(noticeBottom(render().root)).toBe(12 + 62 + 10);
    expect(without).toBe(12 + 62 + 10);
  });

  it("shows above the bar, and not over an open panel", () => {
    quick.notice = "Assigned to Sam Rivera.";
    const tree = render();
    const texts = () =>
      tree.root
        .findAll((node) => (node.type as unknown) === "Text")
        .map((node) => node.props.children);
    expect(texts()).toContain("Assigned to Sam Rivera.");
    act(() => plus(tree.root)!.props.onPress());
    expect(texts()).not.toContain("Assigned to Sam Rivera.");
  });
});
