import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";
import { usePathname, useRouter } from "expo-router";

type Read<T> = {
  data: T | undefined;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  error: unknown;
  refetch: () => Promise<unknown>;
};
const read = <T,>(data: T | undefined, isError = false): Read<T> => ({
  data,
  isError,
  isFetching: false,
  fetchStatus: "idle",
  // A request that got no answer: the failure a retry can fix.
  error: isError ? { statusCode: 503, message: "down" } : null,
  refetch: vi.fn(async () => undefined),
});

const state = vi.hoisted(() => ({
  chapterId: "c1" as string | null,
  isChapterResolving: false,
  signOut: vi.fn(async () => undefined),
  chapters: undefined as unknown,
  legal: undefined as unknown,
  permissions: undefined as unknown,
  current: undefined as unknown,
  me: undefined as unknown,
  kept: null as unknown,
  keepOpen: vi.fn(),
  forget: vi.fn(),
  selectChapter: vi.fn<(id: string) => Promise<boolean>>(async () => true),
}));

vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.selectChapter,
}));
vi.mock("@repo/hooks", async () => {
  const gate = await vi.importActual<typeof import("@repo/hooks/app-gate")>(
    "@repo/hooks/app-gate",
  );
  const steps = await vi.importActual<typeof import("@repo/hooks/join-steps")>(
    "@repo/hooks/join-steps",
  );
  const only = await vi.importActual<
    typeof import("@repo/hooks/use-only-chapter")
  >("@repo/hooks/use-only-chapter");
  return {
    ...gate,
    ...only,
    NAME_ONLY_PARAM: steps.NAME_ONLY_PARAM,
    NAME_ONLY_VALUE: steps.NAME_ONLY_VALUE,
    useCurrentUser: () => state.me,
    useChapterAccent: () => null,
    useListChapters: () => state.chapters,
    useLegalAcceptance: () => state.legal,
    useMyPermissions: () => state.permissions,
    useCurrentChapter: () => state.current,
  };
});
vi.mock("@repo/hooks/kept-shell", () => ({ useKeptShell: () => state.kept }));
const keptCopy = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/launch/kept-shell-provider", () => ({
  useKeptCopy: () =>
    (keptCopy.value ??= { keepOpen: state.keepOpen, forget: state.forget }),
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
  OFFLINE_COPY,
} from "@repo/validation";
import { accessHold, endAccessHold } from "@repo/hooks/access-hold";
import { onlineManager } from "@tanstack/react-query";
import { GATE_RETRY_MS, useGateOpen } from "@repo/hooks/kept-gate";
import type { KeptShell } from "@repo/hooks/kept-shell";
import { AppGate } from "@/frapp/gate/app-gate";
import { screenText } from "@/test/screen-text";

/** What a device keeps for a member it opened the app for before (#8691). */
const KEPT: KeptShell = {
  open: true,
  me: null,
  permissions: ["members:view"],
  chapter: { name: "Alpha", kind: "chapter" },
  tasks: null,
  home: null,
  documents: null,
  stars: null,
  albums: null,
  lastMeeting: null,
  events: null,
  roleIds: null,
  categories: null,
  arrangement: null,
  ai: null,
};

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
    vi.mocked(usePathname).mockReturnValue("/chat");
    state.chapterId = "c1";
    state.isChapterResolving = false;
    state.chapters = read([member("c1")]);
    state.legal = read({ required: false });
    state.permissions = read({ permissions: ["members:view"] });
    state.current = read({ kind: "chapter" });
    state.me = read({ id: "u1", name_confirmed_at: "2026-12-17T12:00:00Z" });
    state.kept = null;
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

  it("opens a member's only chapter for them, and asks with it when it won't open", async () => {
    state.chapterId = null;
    draw();
    expect(state.selectChapter).toHaveBeenCalledExactlyOnceWith("c1");
    expect(showsApp()).toBe(false);
    await act(async () => undefined);
    expectNoLeaving();
    act(() => tree!.unmount());

    state.selectChapter.mockResolvedValueOnce(false);
    draw();
    await act(async () => undefined);
    expect(state.selectChapter).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/chapters");
  });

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
    ["an account in no chapter", () => (state.chapters = read([])), "/join"],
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
      "/chapters",
    ],
    [
      "a member who hasn't finished joining",
      () => (state.chapters = read([member("c1", false)])),
      "/welcome",
    ],
  ])("hands %s to the screen that asks it, once", (_, arrange, path) => {
    arrange();
    draw();
    expect(showsApp()).toBe(false);
    act(() => tree!.update(<AppGate>{null}</AppGate>));
    expect(vi.mocked(router.replace).mock.calls).toEqual([[path]]);
  });

  it("waits for a list of none that is being read again: they may have just got one", () => {
    state.chapters = { ...read([]), fetchStatus: "fetching" };
    draw();
    expect(showsApp()).toBe(false);
    expectNoLeaving();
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

  it("keeps saying it while the read is asked again, and opens once it answers", () => {
    state.legal = read(undefined, true);
    draw();
    state.legal = read(undefined);
    act(() => tree!.update(<AppGate>{null}</AppGate>));
    expect(screenText(tree!)).toContain(APP_GATE_WORDS.failedTitle);
    state.legal = read({ required: false });
    act(() => tree!.update(<AppGate>{null}</AppGate>));
    expect(screenText(tree!)).not.toContain(APP_GATE_WORDS.failedTitle);
  });

  it("asks a failed read again by itself", () => {
    vi.useFakeTimers();
    state.legal = read(undefined, true);
    draw();
    act(() => void vi.advanceTimersByTime(GATE_RETRY_MS));
    expect((state.legal as Read<unknown>).refetch).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("says there is no connection when a read can't be sent", () => {
    onlineManager.setOnline(false);
    state.permissions = { ...read(undefined), fetchStatus: "paused" };
    draw();
    expect(screenText(tree!)).toContain(OFFLINE_COPY);
    expect(screenText(tree!)).toContain(APP_GATE_WORDS.failedTitle);
    act(() => onlineManager.setOnline(true));
  });

  it("draws its own page for a member whose roles grant nothing", async () => {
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
    await act(async () => button("Sign out").props.onPress());
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("sends a council that lands on a chapter-only page to the first tab", () => {
    state.current = read({ kind: "council" });
    vi.mocked(usePathname).mockReturnValue("/tasks");
    draw();
    expect(showsApp()).toBe(false);
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/chat"]]);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sends a chapter that lands on a council's Chapters to the first tab (#8307)", () => {
    state.current = read({ kind: "chapter" });
    vi.mocked(usePathname).mockReturnValue("/council-chapters");
    draw();
    expect(showsApp()).toBe(false);
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/chat"]]);
  });

  it("leaves a council on its Chapters", () => {
    state.current = read({ kind: "council" });
    vi.mocked(usePathname).mockReturnValue("/council-chapters");
    draw();
    expect(showsApp()).toBe(true);
    expectNoLeaving();
  });

  it("leaves a council on a page its space has", () => {
    state.current = read({ kind: "council" });
    vi.mocked(usePathname).mockReturnValue("/directory");
    draw();
    expect(showsApp()).toBe(true);
    expectNoLeaving();
  });

  it("sends a set-up member who never confirmed their real name to the name step alone (#8209)", () => {
    state.me = read({ id: "u1", name_confirmed_at: null });
    draw();
    expect(showsApp()).toBe(false);
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      ["/welcome?only=name"],
    ]);
  });

  /**
   * A returning member's own app while the check is out (#8691; Paul,
   * 2026-12-22), by the hook web's gate uses.
   */
  describe("drawing from the kept copy", () => {
    function Page() {
      return <Text>{useGateOpen() ? "checked app" : "kept app"}</Text>;
    }
    const gate = () => (
      <AppGate>
        <Page />
      </AppGate>
    );
    const start = () =>
      act(() => {
        tree = create(gate());
      });
    const redraw = () => act(() => tree!.update(gate()));
    const held = () => accessHold() !== null;

    beforeEach(() => {
      endAccessHold(true);
      state.kept = KEPT;
      state.permissions = read(undefined);
    });

    it("draws the app from the copy, holding every other read, then opens it", () => {
      start();
      expect(screenText(tree!)).toBe("kept app");
      expect(held()).toBe(true);
      state.permissions = read({ permissions: ["members:view"] });
      redraw();
      expect(screenText(tree!)).toBe("checked app");
      expect(held()).toBe(false);
      expect(state.keepOpen).toHaveBeenLastCalledWith(true);
    });

    it("draws at launch, before the router knows which screen is opening", () => {
      // As on a device: nothing under the gate is mounted, so it reads "/".
      vi.mocked(usePathname).mockReturnValue("/");
      start();
      expect(screenText(tree!)).toBe("kept app");
    });

    it("draws the still shape with nothing kept", () => {
      state.kept = null;
      start();
      expect(screenText(tree!)).toBe("");
      expect(held()).toBe(false);
    });

    it("goes on drawing when a notification opens its channel over the list", () => {
      start();
      vi.mocked(usePathname).mockReturnValue("/channel");
      redraw();
      expect(screenText(tree!)).toBe("kept app");
    });

    it("keeps the app up, and the copy, when the check itself fails", () => {
      start();
      state.permissions = read(undefined, true);
      redraw();
      expect(screenText(tree!)).toBe("kept app");
      expect(held()).toBe(true);
      expect(state.forget).not.toHaveBeenCalled();
    });

    it("deletes the copy for a member with no access left", () => {
      start();
      state.permissions = read({ permissions: [] });
      redraw();
      expect(screenText(tree!)).toContain(NO_ACCESS_WORDS.title);
      expect(state.forget).toHaveBeenCalledTimes(1);
      expect(state.keepOpen).toHaveBeenLastCalledWith(false);
    });

    it("deletes the copy as soon as the memberships leave the chapter out", () => {
      start();
      state.chapters = read([member("c2")]);
      redraw();
      expect(screenText(tree!)).not.toContain("kept app");
      expect(state.forget).toHaveBeenCalledTimes(1);
    });
  });
});
