import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The plus's New poll, New event and New task on the phone (#7037, #7090,
 * #7008): web's `CreatePane` (`apps/web/frapp/chat/create-pane.spec.tsx`)
 * as a pushed screen, in web's words. The poll commits in the floating
 * action bar; Event and Task are Calendar's forms. What a form makes waits
 * in the conversation's box as a card until Send (#8187), and opens here
 * again, filled, to change it.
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
  postFindTime: vi.fn(),
  refreshed: [] as string[],
  createEvent: vi.fn(),
  createTask: vi.fn(),
  channels: [] as unknown[],
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAllChannels: () => ({ data: state.channels }),
}));
vi.mock("@repo/hooks/conversation-people", async (importOriginal) => {
  const { betweenChaptersHooks } = await import("@/test/between-chapters");
  const { ConversationPeopleProvider } = await betweenChaptersHooks({
    useChannels: () => ({ data: state.channels }),
  });
  return { ...(await importOriginal<object>()), ConversationPeopleProvider };
});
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
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",

  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-frapp-client")
    >()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-now", () => ({
  useNow: () => Date.now(),
}));
vi.mock("@repo/hooks/use-event-types", () => ({
  useEventTypes: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useCreateEvent: () => ({ mutateAsync: state.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapter-accent")>()),
  useChapterAccent: () => null,
}));
// A .tsx file, which the package path can't name.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useCreateTask: () => ({ mutateAsync: state.createTask }),
  useUpdateTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: null, fetchStatus: "idle" }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChapterModulesRead: () => ({
    status: state.modules,
    isEnabled: (key: string) => key !== "polls" || state.pollsOn,
    pollsEnabled: state.pollsOn,
    retry: vi.fn(),
  }),
  paidWriteHold: () => ({ hold: state.paidHold, loading: false }),
}));
// Nobody is left out of Everyone here (#8816).
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: [], isError: false }),
  useMemberDisplayNames: () => ({
    // Not in name order, so a list that skipped its sort would show it.
    byId: { u2: "Sam Ortiz", u1: "Alex Rivera" },
    nameFor: (id: string) => ({ u2: "Sam Ortiz", u1: "Alex Rivera" })[id] ?? "",
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/chat-record-writes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chat-record-writes")>()),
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
  postFindTime: state.postFindTime,
}));
vi.mock("@/lib/chat/use-chat-runtime", () => ({
  useChatActionContext: () => ({ ctx: state.ctx, viewerId: "u1" }),
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string; lasting?: boolean }) =>
    state.toasts.push(message),
  toast: (message: { line: string; lasting?: boolean }) =>
    state.toasts.push(message),
}));

import { useRouter } from "expo-router";
import {
  forgetCreateDrafts,
  keepCreateDraft,
  keptCreateDraft,
  keptWaitingCard,
} from "@repo/hooks/create-drafts";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  EVENT_FORM_LABELS,
  EVENT_FORM_WORDS,
} from "@repo/chat-core/event-form";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import { TASK_FORM_LABELS, TASK_FORM_WORDS } from "@repo/chat-core/task-form";
import {
  COMPOSER_CARD_WORDS,
  CONTROL_WORDS,
  CREATE_CARD_WORDS,
  UNSAVED_CHANGES_WORDS,
} from "@repo/validation";
import { CreateScreen } from "@/frapp/chat/create-screen";
import { resetJumpRequests, useJumpRequests } from "@/frapp/chat/jump-request";
import { channelPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText, spokenTitle } from "@/test/screen-text";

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
  const create_ = () => button(COMPOSER_CARD_WORDS.addToMessage);

  it("goes back to the conversation from a form nobody can send between chapters", async () => {
    state.channels = [{ id: "c1", type: "COUNCIL_JOB" }];
    try {
      await act(async () => {
        tree = create(
          <FrappUi>
            <CreateScreen kind="event" channelId="c1" />
          </FrappUi>,
        );
      });
      expect(useRouter().replace).toHaveBeenCalledWith(channelPath("c1"));
      expect(screenText(tree!)).toBe("");
    } finally {
      state.channels = [];
    }
  });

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
    await press(COMPOSER_CARD_WORDS.addToMessage);
    expect(state.post).not.toHaveBeenCalled();
  });

  it("puts the poll in the box as a card and goes back: it posts on Send (#8187)", async () => {
    await draw();
    await fill();
    const toggle = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        typeof node.props.onValueChange === "function",
    );
    await act(async () => toggle.props.onValueChange(true));
    expect(create_().props.accessibilityHint).toBeUndefined();
    await press(COMPOSER_CARD_WORDS.addToMessage);
    // Nothing is made until Send: removing the card leaves nothing behind.
    expect(state.post).not.toHaveBeenCalled();
    const card = keptWaitingCard<ComposerCard>("u1", "c1")!;
    expect(card.kind).toBe("poll");
    expect(card.made).toBe(true);
    expect(card.face.title).toBe("wings or pizza");
    expect(card.face.options).toEqual(["wings", "pizza"]);
    expect(card.face.multiple).toBe(true);
    expect(card.send.via).toBe("poll");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    // The card holds the draft now; the form keeps none of its own.
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("opens a waiting poll as Edit poll, filled, with Update grey until a change", async () => {
    await draw();
    await fill();
    await press(COMPOSER_CARD_WORDS.addToMessage);
    act(() => tree?.unmount());
    vi.mocked(useRouter().back).mockClear();
    await draw();
    expect(screenText(tree!)).toContain(COMPOSER_CARD_WORDS.editTitle.poll);
    expect(field(CREATE_CARD_WORDS.question).props.value).toBe(
      "wings or pizza",
    );
    const update = () => button(COMPOSER_CARD_WORDS.update);
    expect(update().props.accessibilityHint).toBe(
      COMPOSER_CARD_WORDS.unchanged,
    );
    await press(COMPOSER_CARD_WORDS.update);
    expect(useRouter().back).not.toHaveBeenCalled();
    await type(CREATE_CARD_WORDS.option(2), "tacos");
    expect(update().props.accessibilityHint).toBeUndefined();
    await press(COMPOSER_CARD_WORDS.update);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    const card = keptWaitingCard<ComposerCard>("u1", "c1")!;
    expect(card.face.options).toEqual(["wings", "tacos"]);
    expect(state.post).not.toHaveBeenCalled();
  });

  it("keeps Edit poll's changes when it is left, and drops them on Cancel", async () => {
    await draw();
    await fill();
    await press(COMPOSER_CARD_WORDS.addToMessage);
    act(() => tree?.unmount());
    await draw();
    await type(CREATE_CARD_WORDS.option(2), "tacos");
    // Swiped back: the changes wait for the card's next press.
    act(() => tree?.unmount());
    await draw();
    expect(field(CREATE_CARD_WORDS.option(2)).props.value).toBe("tacos");
    expect(
      button(COMPOSER_CARD_WORDS.update).props.accessibilityHint,
    ).toBeUndefined();
    // The new form's own draft is untouched by them.
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
    await press(CONTROL_WORDS.cancel);
    await press(UNSAVED_CHANGES_WORDS.discard);
    act(() => tree?.unmount());
    await draw();
    expect(field(CREATE_CARD_WORDS.option(2)).props.value).toBe("pizza");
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

  it("asks before Cancel throws work away, and leaves at once with none", async () => {
    await draw();
    await press(CONTROL_WORDS.cancel);
    expect(useRouter().back).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    keepCreateDraft("u1", "c1", "poll", undefined);
    act(() => tree?.unmount());
    await draw();
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    await press(CONTROL_WORDS.cancel);
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.title);
    await press(UNSAVED_CHANGES_WORDS.discard);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("keeps the work on Keep editing", async () => {
    await draw();
    await type(CREATE_CARD_WORDS.question, "wings or pizza");
    await press(CONTROL_WORDS.cancel);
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
    await press(COMPOSER_CARD_WORDS.addToMessage);
    expect(state.post).not.toHaveBeenCalled();

    act(() => tree?.unmount());
    state.permissions = ["polls:create"];
    state.pollsOn = false;
    await draw();
    expect(create_().props.accessibilityHint).toBe("Off in Settings");
  });
});

/**
 * What the plus's other forms share. Event and Task are Calendar's own New
 * event and New task (3A9, #7008), opened over the conversation, posting
 * their card there when the thing can carry one, as web's pane decides. The
 * forms' own rows are `event-form-screen.spec.tsx`'s and
 * `task-form-screen.spec.tsx`'s.
 */
function harness(kind: "event" | "find_time" | "task") {
  const box: { tree?: ReactTestRenderer } = {};
  const root = () => box.tree!.root;
  const draw = async () => {
    await act(async () => {
      box.tree = create(
        <FrappUi>
          <Under channelId="c1" />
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

/** The conversation under the form, and how often it is sent to its newest. */
const toNewest = vi.fn();
function Under({ channelId }: { channelId: string }) {
  useJumpRequests(channelId, vi.fn(), toNewest, true);
  return null;
}

function reset() {
  vi.clearAllMocks();
  resetJumpRequests();
  forgetCreateDrafts();
  state.ctx = { userId: "u1" };
  state.postEvent.mockImplementation(async () => ({ ok: true }));
  state.postTask.mockImplementation(async () => ({ ok: true }));
  state.postFindTime.mockImplementation(async () => ({ ok: true }));
  state.createEvent.mockImplementation(async () => ({ id: "e1" }));
  state.createTask.mockImplementation(async () => ({ id: "t1" }));
  state.toasts = [];
  state.modules = "ready";
  state.captured = [];
  state.offline = false;
  state.paidHold = null;
  state.refreshed = [];
}

describe("the plus's Find a time on the phone (#9181)", () => {
  const ui = harness("find_time");
  const text = () => screenText(ui.box.tree!);
  beforeEach(() => {
    reset();
    state.permissions = ["events:create", "members:view"];
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => ui.box.tree?.unmount());
    ui.box.tree = undefined;
  });

  it("opens on its own, with no way back to New event, and says how it ends", async () => {
    await ui.draw();
    expect(text()).toContain(FIND_TIME_FORM_WORDS.title);
    expect(() => ui.button(FIND_TIME_FORM_WORDS.backToEvent)).toThrow();
    const order = [
      FIND_TIME_FORM_WORDS.length,
      FIND_TIME_FORM_WORDS.closes,
      FIND_TIME_FORM_WORDS.onEnd,
      FIND_TIME_FORM_WORDS.endings.make,
    ].map((words) => text().indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("posts the card to its conversation and goes back there", async () => {
    await ui.draw();
    await ui.type(FIND_TIME_FORM_WORDS.name, "Exec dinner");
    await ui.press(FIND_TIME_FORM_WORDS.send);
    expect(state.postFindTime).toHaveBeenCalledOnce();
    expect(state.postFindTime.mock.calls[0]).toContainEqual(
      expect.objectContaining({
        payload: expect.objectContaining({
          title: "Exec dinner",
          on_end: "make",
        }),
      }),
    );
    expect(useRouter().back).toHaveBeenCalled();
    // The conversation under it shows the card, wherever its list was.
    expect(toNewest).toHaveBeenCalledOnce();
  });

  it("stays open, and is recorded, when it couldn't post", async () => {
    const cause = new Error("no");
    state.postFindTime.mockImplementation(async () => ({
      ok: false,
      error: FIND_TIME_FORM_WORDS.failed,
      cause,
    }));
    await ui.draw();
    await ui.type(FIND_TIME_FORM_WORDS.name, "Exec dinner");
    await ui.press(FIND_TIME_FORM_WORDS.send);
    expect(state.toasts).toContainEqual(
      expect.objectContaining({ line: FIND_TIME_FORM_WORDS.failed }),
    );
    expect(state.captured).toEqual([cause]);
    expect(useRouter().back).not.toHaveBeenCalled();
    expect(toNewest).not.toHaveBeenCalled();
  });

  it("is held by the plus's rules for a role that can't make events", async () => {
    state.permissions = [];
    await ui.draw();
    await ui.type(FIND_TIME_FORM_WORDS.name, "Exec dinner");
    expect(ui.button(FIND_TIME_FORM_WORDS.send).props.accessibilityHint).toBe(
      "Locked for your role",
    );
    await ui.press(FIND_TIME_FORM_WORDS.send);
    expect(state.postFindTime).not.toHaveBeenCalled();
  });
});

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
  const create_ = () => ui.button(COMPOSER_CARD_WORDS.addToMessage);

  it("opens Calendar's New event, with Cancel and Add to message on top", async () => {
    await ui.draw();
    expect(spokenTitle(ui.box.tree!)).toBe(EVENT_FORM_LABELS.newTitle);
    expect(ui.button("Cancel")).toBeDefined();
    expect(create_().props.accessibilityHint).toBe(EVENT_FORM_WORDS.nameNeeded);
  });

  it("puts its card in the box and goes back: it is made on Send (#8187)", async () => {
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    expect(create_().props.accessibilityHint).toBeUndefined();
    await ui.press(COMPOSER_CARD_WORDS.addToMessage);
    expect(state.postEvent).not.toHaveBeenCalled();
    expect(state.createEvent).not.toHaveBeenCalled();
    const card = keptWaitingCard<ComposerCard>("u1", "c1")!;
    expect(card.kind).toBe("event");
    expect(card.face.title).toBe("Chapter dinner");
    expect(card.send.via).toBe("event");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
  });

  it("puts an event only for some people in the box too: it goes as a private card (#8279)", async () => {
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Officers dinner");
    await ui.pressRow(EVENT_FORM_LABELS.who);
    await ui.press("Sam Ortiz");
    await ui.press(COMPOSER_CARD_WORDS.addToMessage);
    expect(state.createEvent).not.toHaveBeenCalled();
    const card = keptWaitingCard<ComposerCard>("u1", "c1")!;
    expect(card.kind).toBe("event");
    expect(card.face.title).toBe("Officers dinner");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("is held by the plan, the connection and the role, as the plus is", async () => {
    state.paidHold = "Read only";
    await ui.draw();
    await ui.type(EVENT_FORM_LABELS.name, "Chapter dinner");
    expect(create_().props.accessibilityHint).toBe("Read only");
    await ui.press(COMPOSER_CARD_WORDS.addToMessage);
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

  it("needs a name and someone it's for, then puts one person's card in the box", async () => {
    await ui.draw();
    expect(spokenTitle(ui.box.tree!)).toBe(TASK_FORM_LABELS.newTitle);
    const add = () => ui.button(COMPOSER_CARD_WORDS.addToMessage);
    expect(add().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsTitle);
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    expect(add().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsPeople);
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Sam Ortiz");
    expect(add().props.accessibilityHint).toBeUndefined();
    await ui.press(COMPOSER_CARD_WORDS.addToMessage);
    expect(state.postTask).not.toHaveBeenCalled();
    const card = keptWaitingCard<ComposerCard>("u1", "c1")!;
    expect(card.kind).toBe("task");
    expect(card.face.title).toBe("Book the venue");
    expect(card.send.via).toBe("task");
    expect(card.face.meta).toContain("Sam Ortiz");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("gives Edit task's second person a copy each at once, and takes the card out (#8187)", async () => {
    await ui.draw();
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Sam Ortiz");
    await ui.press(COMPOSER_CARD_WORDS.addToMessage);
    expect(keptWaitingCard("u1", "c1")).toBeDefined();
    act(() => ui.box.tree?.unmount());
    await ui.draw();
    expect(spokenTitle(ui.box.tree!)).toBe(COMPOSER_CARD_WORDS.editTitle.task);
    await ui.pressRow(TASK_FORM_LABELS.people);
    await ui.press("Alex Rivera");
    // No longer one person's card: the button says what it does now.
    expect(() => ui.button(COMPOSER_CARD_WORDS.update)).toThrow();
    await ui.press(TASK_FORM_LABELS.give);
    expect(state.createTask).toHaveBeenCalledTimes(1);
    // Nothing is left in the box to give Sam a second one on Send.
    expect(keptWaitingCard("u1", "c1")).toBeUndefined();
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
    expect(state.toasts).toEqual([
      expect.objectContaining({ line: TASK_FORM_LABELS.givenNoCard(2) }),
    ]);
  });

  it("waits offline: Reconnect first", async () => {
    state.offline = true;
    await ui.draw();
    await ui.type(TASK_FORM_LABELS.name, "Book the venue");
    expect(
      ui.button(COMPOSER_CARD_WORDS.addToMessage).props.accessibilityHint,
    ).toBe("Reconnect first");
  });
});
