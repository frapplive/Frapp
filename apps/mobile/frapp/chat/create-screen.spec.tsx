import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The plus's New poll, New event and New task on the phone (#7037, #7090,
 * #7008): web's `CreatePane` (`apps/web/frapp/chat/create-pane.spec.tsx`)
 * as a pushed screen, in web's words. The poll commits in the floating
 * action bar; Event and Task are Calendar's forms.
 */
const state = vi.hoisted(() => ({
  permissions: ["polls:create"] as string[],
  ctx: { userId: "u1" } as Record<string, unknown> | null,
  post: vi.fn(),
  toasts: [] as { line: string; lasting?: boolean }[],
  modules: "ready" as "ready" | "loading" | "offline" | "error",
  pollsOn: true,
  captured: [] as unknown[],
  offline: false,
  paidHold: null as string | null,
  postEvent: vi.fn(),
  postTask: vi.fn(),
  refreshed: [] as string[],
  createEvent: vi.fn(),
  createTask: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useShowsInOptions: () => [
    { value: "auto", label: "The channel for who's invited" },
  ],
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// The task form's From reads the who directory (#7897).
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [] }),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useViewerUserId: () => "u1",
  useActiveChapterId: () => "ch1",
  useNow: () => Date.now(),
  useEventTypes: () => ({ data: [] }),
  useCreateEvent: () => ({ mutateAsync: state.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: vi.fn() }),
  useCreateTask: () => ({ mutateAsync: state.createTask }),
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
  useUpdateTask: () => ({ mutateAsync: vi.fn() }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useCurrentChapter: () => ({ data: null, fetchStatus: "idle" }),
  useChapterModulesRead: () => ({
    status: state.modules,
    isEnabled: (key: string) => key !== "polls" || state.pollsOn,
    pollsEnabled: state.pollsOn,
    retry: vi.fn(),
  }),
  paidWriteHold: () => ({ hold: state.paidHold, loading: false }),
  useMemberDisplayNames: () => ({
    // Not in name order, so a list that skipped its sort would show it.
    byId: { u2: "Sam Ortiz", u1: "Alex Rivera" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  withChatRecordRefresh: async (
    _client: unknown,
    kind: string,
    write: () => Promise<unknown>,
  ) => {
    state.refreshed.push(kind);
    return write();
  },
}));
// Who an event or a task can be for: two members, no roles.
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u2", display_name: "Sam Ortiz", role_ids: [] },
      { user_id: "u1", display_name: "Alex Rivera", role_ids: [] },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/event-who-choices")>();
  const members = [
    { user_id: "u2", display_name: "Sam Ortiz" },
    { user_id: "u1", display_name: "Alex Rivera" },
  ];
  return {
    ...real,
    useWhoChoices: (options: { roles?: boolean } = {}) => ({
      ...real.whoChoicesFrom([], [], members, {
        people: true,
        roles: options.roles ?? true,
        rolesLoaded: true,
        tiersLoaded: true,
      }),
      loading: false,
      failed: false,
    }),
  };
});
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@sentry/react-native", () => ({
  captureException: (error: unknown) => state.captured.push(error),
}));
vi.mock("@repo/chat-core/dispatch", async () => ({
  ...(await vi.importActual<typeof import("@repo/chat-core/dispatch")>(
    "@repo/chat-core/dispatch",
  )),
  postPoll: state.post,
  postEvent: state.postEvent,
  postTask: state.postTask,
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
import {
  EVENT_FORM_LABELS,
  EVENT_FORM_WORDS,
  eventFormNoCardLine,
} from "@repo/chat-core/event-form";
import { TASK_FORM_LABELS, TASK_FORM_WORDS } from "@repo/chat-core/task-form";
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
    state.offline = false;
    state.paidHold = null;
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
    expect(field(CREATE_CARD_WORDS.question).props.multiline).toBe(true);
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

  it("offers every poster Doesn't close, since they can close it (#4385)", async () => {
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
    // Not tied to polls:create: a creator closes their own poll (#4046).
    state.permissions = [];
    await draw();
    expect(choices()).toContain("Doesn't close");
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
    expect(create_().props.accessibilityHint).toBe("Locked for your role");
    await press(CREATE_CARD_WORDS.createPoll);
    expect(state.post).not.toHaveBeenCalled();

    act(() => tree?.unmount());
    state.permissions = ["polls:create"];
    state.pollsOn = false;
    await draw();
    expect(create_().props.accessibilityHint).toBe("Off in Settings");
  });
});

/**
 * What the plus's Event and Task share: Calendar's own New event and New
 * task (3A9, #7008), opened over the conversation, posting their card there
 * when the thing can carry one, as web's pane decides. The forms' own rows
 * are `event-form-screen.spec.tsx`'s and `task-form-screen.spec.tsx`'s.
 */
function harness(kind: "event" | "task") {
  const box: { tree?: ReactTestRenderer } = {};
  const root = () => box.tree!.root;
  const draw = async () => {
    await act(async () => {
      box.tree = create(
        <FrappUi>
          <CreateScreen kind={kind} channelId="c1" />
        </FrappUi>,
      );
    });
  };
  const button = (label: string) => {
    const node = root()
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No button "${label}"`);
    return node;
  };
  const press = async (label: string) => {
    const node = button(label);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  /** A row, by the start of what a screen reader hears. */
  const pressRow = async (start: string) => {
    const node = root()
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) =>
        (each.props.accessibilityLabel as string | undefined)?.startsWith(
          start,
        ),
      );
    if (!node) throw new Error(`No row "${start}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (label: string, words: string) => {
    const node = root()
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No field "${label}"`);
    await act(async () => node.props.onChangeText(words));
  };
  return { box, draw, button, press, pressRow, type };
}

function reset() {
  vi.clearAllMocks();
  forgetCreateDrafts();
  state.ctx = { userId: "u1" };
  state.postEvent.mockImplementation(async () => ({ ok: true }));
  state.postTask.mockImplementation(async () => ({ ok: true }));
  state.createEvent.mockImplementation(async () => ({ id: "e1" }));
  state.createTask.mockImplementation(async () => ({ id: "t1" }));
  state.toasts = [];
  state.modules = "ready";
  state.captured = [];
  state.offline = false;
  state.paidHold = null;
  state.refreshed = [];
}

describe("the plus's Event on the phone", () => {
  const ui = harness("event");
  beforeEach(() => {
    reset();
    state.permissions = ["events:create", "members:view"];
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => ui.box.tree?.unmount());
    ui.box.tree = undefined;
  });
  const create_ = () => ui.button(EVENT_FORM_LABELS.create);

  it("opens Calendar's New event, with Cancel and Create on top", async () => {
    await ui.draw();
    const text = screenText(ui.box.tree!);
    expect(text).toContain(EVENT_FORM_LABELS.newTitle);
    expect(ui.button("Cancel")).toBeDefined();
    expect(create_().props.accessibilityHint).toBe(EVENT_FORM_WORDS.nameNeeded);
  });

  it("posts its card through the conversation, and goes back to it", async () => {
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    expect(create_().props.accessibilityHint).toBeUndefined();
    await ui.press(EVENT_FORM_LABELS.create);
    expect(state.postEvent).toHaveBeenCalledTimes(1);
    const [ctx, channelId, input] = state.postEvent.mock.calls[0]!;
    expect(ctx).toBe(state.ctx);
    expect(channelId).toBe("c1");
    expect(input.name).toBe("Chapter dinner");
    const length =
      new Date(input.end_time).getTime() - new Date(input.start_time).getTime();
    expect(length).toBe(3_600_000);
    expect(state.createEvent).not.toHaveBeenCalled();
    // The phone's calendar has no Realtime listener: the write refreshes it.
    expect(state.refreshed).toEqual(["event"]);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
  });

  it("makes an event only for some people without a card, and says so", async () => {
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Officers dinner");
    await ui.pressRow(EVENT_FORM_LABELS.who);
    await ui.press("Sam Ortiz");
    await ui.press(EVENT_FORM_LABELS.create);
    expect(state.postEvent).not.toHaveBeenCalled();
    expect(state.createEvent).toHaveBeenCalledTimes(1);
    expect(state.toasts).toEqual([
      { line: eventFormNoCardLine("Officers dinner", "keptOut") },
    ]);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("closes and says so when the event was made but its answer was lost", async () => {
    const lost = new Error("cache bookkeeping");
    state.postEvent.mockImplementation(async () => {
      throw lost;
    });
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    await ui.press(EVENT_FORM_LABELS.create);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    // It stays until closed: missed, the event gets made twice.
    expect(state.toasts).toEqual([
      { line: CREATE_CARD_WORDS.eventUnconfirmed, lasting: true },
    ]);
    expect(state.captured).toEqual([lost]);
  });

  it("says why an event wasn't made and keeps it", async () => {
    state.postEvent.mockImplementation(async () => ({
      ok: false,
      error: "Events are turned off",
    }));
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    await ui.press(EVENT_FORM_LABELS.create);
    expect(screenText(ui.box.tree!)).toContain("Events are turned off");
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "event")).toBeDefined();
  });

  it("is held by the plan, the connection and the role, as the plus is", async () => {
    state.paidHold = "Payment past due";
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    expect(create_().props.accessibilityHint).toBe("Payment past due");
    await ui.press(EVENT_FORM_LABELS.create);
    expect(state.postEvent).not.toHaveBeenCalled();

    act(() => ui.box.tree?.unmount());
    state.paidHold = null;
    state.offline = true;
    await ui.draw();
    expect(create_().props.accessibilityHint).toBe("Reconnect first");

    act(() => ui.box.tree?.unmount());
    state.offline = false;
    state.permissions = ["polls:create"];
    await ui.draw();
    expect(create_().props.accessibilityHint).toBe("Locked for your role");
  });
});

describe("the plus's Task on the phone", () => {
  const ui = harness("task");
  beforeEach(() => {
    reset();
    state.permissions = ["tasks:manage", "members:view"];
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => ui.box.tree?.unmount());
    ui.box.tree = undefined;
  });
  const give = () => ui.button(TASK_FORM_LABELS.give);

  it("needs a name and someone it's for, then posts one person's card", async () => {
    await ui.draw();
    expect(screenText(ui.box.tree!)).toContain(TASK_FORM_LABELS.newTitle);
    expect(give().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsTitle);
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    expect(give().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsPeople);
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Sam Ortiz");
    expect(give().props.accessibilityHint).toBeUndefined();
    await ui.press(TASK_FORM_LABELS.give);
    expect(state.postTask).toHaveBeenCalledWith(state.ctx, "c1", {
      title: "Book the venue",
      assignee_id: "u2",
    });
    // As web posts it: the task board is refreshed too.
    expect(state.refreshed).toEqual(["task"]);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("gives several people a copy each, without a card, and says so", async () => {
    await ui.draw();
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Sam Ortiz");
    await ui.press("Alex Rivera");
    await ui.press(TASK_FORM_LABELS.give);
    expect(state.postTask).not.toHaveBeenCalled();
    expect(state.createTask).toHaveBeenCalledWith({
      title: "Book the venue",
      assignee_ids: ["u2", "u1"],
    });
    expect(state.toasts).toEqual([{ line: TASK_FORM_LABELS.givenNoCard(2) }]);
  });

  it("waits offline: Reconnect first", async () => {
    state.offline = true;
    await ui.draw();
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    expect(give().props.accessibilityHint).toBe("Reconnect first");
  });

  it("closes and says so when the task's answer was lost", async () => {
    state.postTask.mockImplementation(async () => ({
      ok: true,
      unconfirmed: true,
    }));
    await ui.draw();
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Alex Rivera");
    await ui.press(TASK_FORM_LABELS.give);
    expect(state.toasts).toEqual([
      { line: CREATE_CARD_WORDS.taskUnconfirmed, lasting: true },
    ]);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });
});
