import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The plus's New poll on the phone (#7037, step 4g2): web's `CreatePane`
 * (`apps/web/frapp/chat/create-pane.spec.tsx`) as a pushed screen, in
 * web's words, with its commit in the floating action bar.
 */
const state = vi.hoisted(() => ({
  permissions: ["polls:create"] as string[],
  ctx: { userId: "u1" } as Record<string, unknown> | null,
  post: vi.fn(),
  toasts: [] as { line: string; lasting?: boolean }[],
  modules: "ready" as "ready" | "loading" | "offline" | "error",
  pollsOn: true,
  captured: [] as unknown[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useCurrentChapter: () => ({ data: null, fetchStatus: "idle" }),
  useChapterModulesRead: () => ({
    status: state.modules,
    isEnabled: (key: string) => key !== "polls" || state.pollsOn,
    pollsEnabled: state.pollsOn,
    retry: vi.fn(),
  }),
  paidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@sentry/react-native", () => ({
  captureException: (error: unknown) => state.captured.push(error),
}));
vi.mock("@repo/chat-core/dispatch", async () => ({
  ...(await vi.importActual<typeof import("@repo/chat-core/dispatch")>(
    "@repo/chat-core/dispatch",
  )),
  postPoll: state.post,
}));
vi.mock("@/lib/chat/use-chat-runtime", () => ({
  useChatActionContext: () => ({ ctx: state.ctx, viewerId: "u1" }),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string; lasting?: boolean }) =>
    state.toasts.push(message),
}));

import { useRouter } from "expo-router";
import { SIGNED_OUT_POST_COPY } from "@repo/chat-core/dispatch";
import {
  forgetCreateDrafts,
  keepCreateDraft,
  keptCreateDraft,
} from "@repo/hooks/create-drafts";
import { CREATE_CARD_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { CreateScreen } from "@/frapp/chat/create-screen";
import { channelPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

describe("New poll on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    forgetCreateDrafts();
    state.permissions = ["polls:create"];
    state.ctx = { userId: "u1" };
    state.post.mockImplementation(async () => ({ ok: true }));
    state.toasts = [];
    state.modules = "ready";
    state.pollsOn = true;
    state.captured = [];
    // Opened from its conversation, which is under it.
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (channelId = "c1") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <CreateScreen kind="poll" channelId={channelId} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const button = (label: string) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`No button "${label}"`);
    return node;
  };
  const press = async (label: string) => {
    const node = button(label);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const field = (label: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No field "${label}"`);
    return node;
  };
  const type = async (label: string, words: string) => {
    const node = field(label);
    await act(async () => node.props.onChangeText(words));
  };
  const fill = async () => {
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    await type(CREATE_CARD_WORDS.option(1), "wings");
    await type(CREATE_CARD_WORDS.option(2), "pizza");
  };
  const create_ = () => button(CREATE_CARD_WORDS.createPoll);

  it("opens on web's title, question and rows, in web's order", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(CREATE_CARD_WORDS.pollTitle);
    const order = [
      CREATE_CARD_WORDS.options,
      CREATE_CARD_WORDS.closes,
      CREATE_CARD_WORDS.multiple,
    ].map((words) => text.indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(field(CREATE_CARD_WORDS.question).props.autoFocus).toBe(true);
    expect(field(CREATE_CARD_WORDS.option(1))).toBeDefined();
    expect(field(CREATE_CARD_WORDS.option(2))).toBeDefined();
  });

  it("is greyed with its reason until it has a question and two options", async () => {
    await draw();
    expect(create_().props.accessibilityHint).toBe(
      CREATE_CARD_WORDS.needsQuestion,
    );
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    expect(create_().props.accessibilityHint).toBe(
      CREATE_CARD_WORDS.needsOptions,
    );
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.post).not.toHaveBeenCalled();
  });

  it("posts the poll card web's form posts, and goes back to the conversation", async () => {
    await draw();
    await fill();
    const toggle = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        typeof node.props.onValueChange === "function",
    );
    await act(async () => toggle.props.onValueChange(true));
    expect(create_().props.accessibilityHint).toBeUndefined();
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.post).toHaveBeenCalledTimes(1);
    const [ctx, channelId, sent] = state.post.mock.calls[0]!;
    expect(ctx).toBe(state.ctx);
    expect(channelId).toBe("c1");
    expect(sent.content).toBe("wings or pizza");
    expect(
      sent.payload.options.map((option: { label: string }) => option.label),
    ).toEqual(["wings", "pizza"]);
    expect(sent.payload.choice_mode).toBe("multi");
    // A day by default, as `/poll` closes.
    const closes = new Date(sent.payload.closes_at).getTime() - Date.now();
    expect(Math.round(closes / 3_600_000)).toBe(24);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("says a posted poll this phone couldn't save until it is closed", async () => {
    state.post.mockImplementation(async () => ({
      ok: true,
      warning: "Posted, but not saved on this phone.",
    }));
    await draw();
    await fill();
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.toasts).toEqual([
      { line: "Posted, but not saved on this phone.", lasting: true },
    ]);
  });

  it("says why a poll didn't post and keeps it", async () => {
    const cause = new Error("disk full");
    state.post.mockImplementation(async () => ({
      ok: false,
      error: "Offline queue is full",
      cause,
    }));
    await draw();
    await fill();
    await press(CREATE_CARD_WORDS.createPoll);
    expect(screenText(tree!)).toContain("Offline queue is full");
    // The cause goes to error reporting, as web's form sends it.
    expect(state.captured).toEqual([cause]);
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "poll")).toBeDefined();
  });

  it("says so when nobody is signed in to post it", async () => {
    state.ctx = null;
    await draw();
    await fill();
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.post).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(SIGNED_OUT_POST_COPY);
  });

  it("adds and removes options", async () => {
    await draw();
    expect(
      pressables().some(
        (each) =>
          each.props.accessibilityLabel === CREATE_CARD_WORDS.removeOption(1),
      ),
    ).toBe(false);
    await press(CREATE_CARD_WORDS.addOption);
    expect(field(CREATE_CARD_WORDS.option(3))).toBeDefined();
    await press(CREATE_CARD_WORDS.removeOption(3));
    expect(() => field(CREATE_CARD_WORDS.option(3))).toThrow();
  });

  it("offers Doesn't close only to a member who could close it", async () => {
    // The picker's choices, as its sheet lists them.
    const choices = () =>
      (
        tree!.root.find(
          (node) =>
            node.props.label === CREATE_CARD_WORDS.closes &&
            Array.isArray(node.props.options),
        ).props.options as { label: string }[]
      ).map((option) => option.label);
    await draw();
    expect(choices()).toContain("Doesn't close");
    act(() => tree?.unmount());
    state.permissions = [];
    await draw();
    expect(choices()).not.toContain("Doesn't close");
    expect(choices()).toContain("1 week");
  });

  it("keeps the draft on the way back, and opens on it with Draft restored", async () => {
    await draw();
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    // A swipe back unmounts the screen; nothing is thrown away.
    act(() => tree?.unmount());
    expect(keptCreateDraft("u1", "c1", "poll")).toMatchObject({
      question: "wings or pizza",
    });
    await draw();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.draftRestored);
    expect(field(CREATE_CARD_WORDS.question).props.value).toBe(
      "wings or pizza",
    );
    // Discard empties it, and keeps nothing.
    await press(UNSAVED_CHANGES_WORDS.discard);
    expect(field(CREATE_CARD_WORDS.question).props.value).toBe("");
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("asks before the X throws work away, and leaves at once with none", async () => {
    await draw();
    await press(`Close ${CREATE_CARD_WORDS.pollTitle}`);
    expect(useRouter().back).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    keepCreateDraft("u1", "c1", "poll", undefined);
    act(() => tree?.unmount());
    await draw();
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    await press(`Close ${CREATE_CARD_WORDS.pollTitle}`);
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.title);
    await press(UNSAVED_CHANGES_WORDS.discard);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("keeps the work on Keep editing", async () => {
    await draw();
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    await press(`Close ${CREATE_CARD_WORDS.pollTitle}`);
    await press(UNSAVED_CHANGES_WORDS.keep);
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(field(CREATE_CARD_WORDS.question).props.value).toBe(
      "wings or pizza",
    );
    expect(keptCreateDraft("u1", "c1", "poll")).toBeDefined();
  });

  it("keeps a draft per conversation", async () => {
    await draw("c1");
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    act(() => tree?.unmount());
    await draw("c2");
    expect(field(CREATE_CARD_WORDS.question).props.value).toBe("");
    expect(screenText(tree!)).not.toContain(
      UNSAVED_CHANGES_WORDS.draftRestored,
    );
  });

  it("doesn't go back when a post answers after the member left the form", async () => {
    let answer: (value: { ok: true }) => void = () => undefined;
    state.post.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    await draw();
    await fill();
    await press(CREATE_CARD_WORDS.createPoll);
    // A swipe back while it is on its way: nothing is offered twice.
    act(() => tree?.unmount());
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
    await act(async () => answer({ ok: true }));
    expect(useRouter().back).not.toHaveBeenCalled();
  });

  it("opens the conversation instead when a link reaches it with nothing under it", async () => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(false);
    await draw();
    expect(useRouter().replace).toHaveBeenCalledWith(channelPath("c1"));
    expect(screenText(tree!)).not.toContain(CREATE_CARD_WORDS.pollTitle);
  });

  it("holds its commit by the plus's rules: a role without polls, or Polls off", async () => {
    state.permissions = [];
    await draw();
    await fill();
    expect(create_().props.accessibilityHint).toBe(
      "Your role can't create polls.",
    );
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.post).not.toHaveBeenCalled();

    act(() => tree?.unmount());
    state.permissions = ["polls:create"];
    state.pollsOn = false;
    await draw();
    expect(create_().props.accessibilityHint).toBe(
      "Polls are turned off in this chapter's Settings.",
    );
  });
});
