import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";

type Read<T> = {
  data: T | undefined;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};
const read = <T,>(data: T | undefined, isError = false): Read<T> => ({
  data,
  isError,
  isFetching: false,
  // A request that got no answer: the failure a retry can fix.
  error: isError ? { statusCode: 503, message: "down" } : null,
  refetch: vi.fn(async () => undefined),
});

const state = vi.hoisted(() => ({
  chapterId: "c1" as string | null,
  isChapterResolving: false,
  signOut: vi.fn(async () => undefined),
  leave: vi.fn(),
  chapters: undefined as unknown,
  legal: undefined as unknown,
  permissions: undefined as unknown,
  current: undefined as unknown,
  welcomeBack: "not-due" as "deciding" | "due" | "not-due",
  createdAt: [] as unknown[],
}));

vi.mock("@repo/hooks", async () => {
  const gate = await vi.importActual<typeof import("@repo/hooks/app-gate")>(
    "@repo/hooks/app-gate",
  );
  return {
    ...gate,
    useChapterAccent: () => null,
    useListChapters: () => state.chapters,
    useLegalAcceptance: () => state.legal,
    useMyPermissions: () => state.permissions,
    useCurrentChapter: () => state.current,
  };
});
vi.mock("@/frapp/onboarding/welcome-back/use-welcome-back-gate", () => ({
  useWelcomeBackGate: (createdAt: unknown) => {
    state.createdAt.push(createdAt);
    return state.welcomeBack;
  },
}));
vi.mock("@/frapp/shell/use-leave-preview", () => ({
  useLeavePreview: () => ({ leave: state.leave, leaving: false }),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    chapterId: state.chapterId,
    isChapterResolving: state.isChapterResolving,
    signOut: state.signOut,
  }),
}));

import {
  APP_GATE_WORDS,
  NO_ACCESS_WORDS,
  PREVIEW_WORDS,
} from "@repo/validation";
import { AppGate } from "@/frapp/gate/app-gate";
import { screenText } from "@/test/screen-text";

const member = (id: string, done = true) => ({
  chapter_id: id,
  has_completed_onboarding: done,
});

/**
 * The phone's gate in front of every new screen (#6447): the verdicts are
 * `resolveAppGate`'s, held to by its own spec; this one holds what the
 * phone does with each.
 */
describe("the new Frapp's gate on the phone", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePathname).mockReturnValue("/x/chat");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    state.chapterId = "c1";
    state.isChapterResolving = false;
    state.chapters = read([member("c1")]);
    state.legal = read({ required: false });
    state.permissions = read({ permissions: ["members:view"] });
    state.current = read({ kind: "chapter" });
    state.welcomeBack = "not-due";
    state.createdAt = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <AppGate>
          <Text>the app</Text>
        </AppGate>,
      );
    });
    return tree!;
  };
  const showsApp = () => screenText(tree!).includes("the app");
  const button = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );
  const expectNoLeaving = () => {
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  };

  it("draws the app for a member who is through", () => {
    draw();
    expect(showsApp()).toBe(true);
    expectNoLeaving();
  });

  it.each([
    ["the memberships", () => (state.chapters = read(undefined))],
    ["the Terms", () => (state.legal = read(undefined))],
    ["the permissions", () => (state.permissions = read(undefined))],
    [
      "the chapter in the token",
      () => {
        state.chapterId = null;
        state.isChapterResolving = true;
      },
    ],
  ])("draws nothing of the app while %s are unanswered", (_, hold) => {
    hold();
    draw();
    expect(showsApp()).toBe(false);
    expect(screenText(tree!)).toBe("");
    // The still shape of a screen, not a blank ground (3H, #7693).
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityRole === "progressbar",
      ).length,
    ).toBeGreaterThan(0);
    expectNoLeaving();
  });

  it.each([
    ["an account in no chapter", () => (state.chapters = read([])), "/x/join"],
    [
      "someone who hasn't agreed to the current Terms",
      () => (state.legal = read({ required: true })),
      "/terms",
    ],
    [
      "a member of several chapters with none open",
      () => {
        state.chapters = read([member("c1"), member("c2")]);
        state.chapterId = null;
      },
      "/x/chapters",
    ],
    [
      "a member who hasn't finished joining",
      () => (state.chapters = read([member("c1", false)])),
      "/x/welcome",
    ],
    [
      "a member back on a phone that never held the account (#6564)",
      () => (state.welcomeBack = "due"),
      "/x/welcome-back",
    ],
  ])("hands %s to today's screen, once", (_, arrange, path) => {
    arrange();
    draw();
    expect(showsApp()).toBe(false);
    act(() => tree!.update(<AppGate>{null}</AppGate>));
    expect(vi.mocked(router.replace).mock.calls).toEqual([[path]]);
  });

  it("says Frapp didn't load when a read failed, and tries only the failed read again", () => {
    state.legal = read(undefined, true);
    draw();
    expect(showsApp()).toBe(false);
    expect(screenText(tree!)).toContain(APP_GATE_WORDS.failedTitle);
    act(() => button("Try again").props.onPress());
    expect((state.legal as Read<unknown>).refetch).toHaveBeenCalledTimes(1);
    expect((state.chapters as Read<unknown>).refetch).not.toHaveBeenCalled();
    expectNoLeaving();
  });

  it("draws its own page for a member whose roles grant nothing", () => {
    state.permissions = read({ permissions: [] });
    draw();
    expect(showsApp()).toBe(false);
    const said = screenText(tree!);
    expect(said).toContain(NO_ACCESS_WORDS.title);
    expect(said).toContain(NO_ACCESS_WORDS.line);
    expectNoLeaving();

    act(() => button(NO_ACCESS_WORDS.again).props.onPress());
    expect((state.permissions as Read<unknown>).refetch).toHaveBeenCalledTimes(
      1,
    );
    act(() => button("Sign out").props.onPress());
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("keeps the preview's way out on the pages it stops at", () => {
    // The Profile tab's menu is behind the gate, and the launch jump opens
    // the new Frapp again on every start, so these two pages carry it.
    state.permissions = read({ permissions: [] });
    draw();
    act(() => button(PREVIEW_WORDS.leave).props.onPress());
    expect(state.leave).toHaveBeenCalledTimes(1);
    act(() => tree?.unmount());

    state.permissions = read({ permissions: ["members:view"] });
    state.legal = read(undefined, true);
    draw();
    act(() => button(PREVIEW_WORDS.leave).props.onPress());
    expect(state.leave).toHaveBeenCalledTimes(2);
  });

  it("sends a council that lands on a chapter-only page to the first tab", () => {
    state.current = read({ kind: "council" });
    vi.mocked(usePathname).mockReturnValue("/x/calendar");
    draw();
    expect(showsApp()).toBe(false);
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/x/chat"]]);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("leaves a council on a page its space has", () => {
    state.current = read({ kind: "council" });
    vi.mocked(usePathname).mockReturnValue("/x/directory");
    draw();
    expect(showsApp()).toBe(true);
    expectNoLeaving();
  });

  it("holds while Welcome back is still being decided (#6564)", () => {
    state.welcomeBack = "deciding";
    draw();
    expect(showsApp()).toBe(false);
    expectNoLeaving();
  });

  it("asks Welcome back about the chapter being opened (#6564)", () => {
    state.chapters = read([
      { ...member("c1"), chapter: { created_at: "2024-01-01T00:00:00Z" } },
    ]);
    draw();
    expect(state.createdAt.at(-1)).toBe("2024-01-01T00:00:00Z");
    expect(showsApp()).toBe(true);
  });

  it("keeps the page a member was headed to when it hands them to Welcome back (#6564 review)", () => {
    vi.mocked(usePathname).mockReturnValue("/x/event");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "e1" });
    state.welcomeBack = "due";
    draw();
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      [`/x/welcome-back?to=${encodeURIComponent("/x/event?id=e1")}`],
    ]);
  });

  it("a member who hasn't finished joining gets joining's welcome, not Welcome back (#6564)", () => {
    state.chapters = read([member("c1", false)]);
    state.welcomeBack = "due";
    draw();
    expect(vi.mocked(router.replace).mock.calls).toEqual([["/x/welcome"]]);
  });
});
