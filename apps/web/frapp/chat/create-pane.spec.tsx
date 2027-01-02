import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATE_CARD_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { forgetCreateDrafts, keptCreateDraft } from "@repo/hooks/create-drafts";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import { TASK_FORM_LABELS, TASK_FORM_WORDS } from "@repo/chat-core/task-form";
import { CreatePane, type CreatePosts } from "./create-pane";
import { InSidePane } from "@/tests/in-side-pane";

/**
 * The plus's forms (#6450 step 3c): each posts what today's plus posts, is
 * greyed with its reason until it is ready, keeps its draft while it is
 * away, and asks before its X throws work away.
 */
const chapter = vi.hoisted(() => ({
  data: { enabled_modules: {} } as Record<string, unknown>,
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
    { value: "c-studio", label: "# studio" },
  ],
}));
// The task form's From reads the who directory (#7897).
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [], sets: "ready" }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",

  useMyPermissions: () => ({
    data: {
      permissions: [
        "events:create",
        "events:update",
        "members:view",
        "tasks:manage",
      ],
    },
  }),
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
  useCreateEvent: () => ({ mutateAsync: createEvent }),
  useUpdateEvent: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({
    data: chapter.data,
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
  }),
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
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
    nameFor: () => undefined,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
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
  useCreateTask: () => ({ mutateAsync: createTask }),
  useUpdateTask: () => ({ mutateAsync: vi.fn() }),
}));

const createEvent = vi.hoisted(() => vi.fn(async () => ({ id: "e1" })));
const createTask = vi.hoisted(() => vi.fn(async () => ({ id: "t1" })));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u1", display_name: "Elias Brandt", role_ids: [] },
      { user_id: "u2", display_name: "Maya Kim", role_ids: [] },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [
      { kind: "person", id: "u1", name: "Elias Brandt" },
      { kind: "person", id: "u2", name: "Maya Kim" },
    ],
    nameOf: (_kind: string, id: string) =>
      ({ u1: "Elias Brandt", u2: "Maya Kim" })[id] ?? id,
    loading: false,
    failed: false,
  }),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

function posts(): CreatePosts {
  return {
    poll: vi.fn(async () => ({ ok: true as const })),
    event: vi.fn(async () => ({ ok: true })),
    task: vi.fn(async () => ({ ok: true })),
    findTime: vi.fn(async () => ({ ok: true as const })),
  };
}

function pane(
  kind: "poll" | "event" | "find_time" | "task",
  overrides: Partial<Parameters<typeof CreatePane>[0]> = {},
) {
  const props = {
    kind,
    channelId: "c1",
    viewerId: "u1",
    posts: posts(),
    onDone: vi.fn(),
    ...overrides,
  };
  return {
    props,
    view: render(
      <InSidePane onClose={props.onDone}>
        <CreatePane {...props} />
      </InSidePane>,
    ),
  };
}

function main(name: string) {
  return screen.getByRole("button", { name });
}

/** What a greyed main button says to a screen reader, or `null`. */
function reasonOf(button: HTMLElement): string | null {
  const id = button.getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

beforeEach(() => {
  // The clock stands still away from the hour: a new event starts at the next
  // one, so a test that crossed it had its start pass before Create.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date().setMinutes(10, 0, 0) });
  chapter.data = { enabled_modules: {} };
  createEvent.mockClear();
  createTask.mockClear();
  forgetCreateDrafts();
  toast.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("New poll", () => {
  it("is greyed with its reason until it has a question and two options", async () => {
    const user = userEvent.setup();
    const { props } = pane("poll");
    const create = main(CREATE_CARD_WORDS.createPoll);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(reasonOf(create)).toBe(CREATE_CARD_WORDS.needsQuestion);
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
      "wings or pizza",
    );
    expect(reasonOf(create)).toBe(CREATE_CARD_WORDS.needsOptions);
    await user.click(create);
    expect(props.posts.poll).not.toHaveBeenCalled();
  });

  it("posts the poll card today's plus posts, and closes", async () => {
    const user = userEvent.setup();
    const { props } = pane("poll");
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
      "wings or pizza",
    );
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.option(1) }),
      "wings",
    );
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.option(2) }),
      "pizza",
    );
    await user.click(
      screen.getByRole("switch", { name: CREATE_CARD_WORDS.multiple }),
    );
    await user.click(main(CREATE_CARD_WORDS.createPoll));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    const sent = vi.mocked(props.posts.poll).mock.calls[0]![0];
    expect(sent.content).toBe("wings or pizza");
    expect(sent.payload.options.map((option) => option.label)).toEqual([
      "wings",
      "pizza",
    ]);
    expect(sent.payload.choice_mode).toBe("multi");
    // A day by default, as `/poll` closes.
    const closes = new Date(sent.payload.closes_at!).getTime() - Date.now();
    expect(Math.round(closes / 3_600_000)).toBe(24);
    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
  });

  it("says why a poll didn't post and keeps it", async () => {
    const user = userEvent.setup();
    const poll = vi.fn(async () => ({
      ok: false as const,
      error: "Offline queue is full",
    }));
    const { props } = pane("poll", { posts: { ...posts(), poll } });
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
      "wings or pizza",
    );
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.option(1) }),
      "wings",
    );
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.option(2) }),
      "pizza",
    );
    await user.click(main(CREATE_CARD_WORDS.createPoll));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Offline queue is full",
        }),
      ),
    );
    expect(props.onDone).not.toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "poll")).toBeDefined();
  });

  it("offers every poster Doesn't close, since they can close it (#4385)", async () => {
    const user = userEvent.setup();
    pane("poll");
    await user.click(screen.getByRole("button", { name: /Closes/ }));
    expect(screen.getByRole("option", { name: /Doesn't close/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /1 week/ })).toBeTruthy();
  });
});

describe("New event", () => {
  it("starts at the next hour for an hour, and posts what /event makes", async () => {
    const user = userEvent.setup();
    const { props } = pane("event");
    const create = main(EVENT_FORM_LABELS.create);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    // Ready, it drops its hover word, which draws the button afresh.
    expect(reasonOf(main(EVENT_FORM_LABELS.create))).toBeNull();
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    const input = vi.mocked(props.posts.event).mock.calls[0]![0];
    expect(input.name).toBe("Chapter dinner");
    const length =
      new Date(input.end_time).getTime() - new Date(input.start_time).getTime();
    expect(length).toBe(3_600_000);
  });

  it("closes and says so when the event was made but its answer was lost", async () => {
    const user = userEvent.setup();
    const event = vi.fn(async () => {
      throw new Error("cache bookkeeping");
    });
    const { props } = pane("event", { posts: { ...posts(), event } });
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    // It stays until closed: missed, the event gets made twice.
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: CREATE_CARD_WORDS.eventUnconfirmed,
        lasting: true,
      }),
    );
  });

  it("is held with the reason in a chat only chapter", async () => {
    const user = userEvent.setup();
    chapter.data = { enabled_modules: {}, chat_only: true };
    const { props } = pane("event");
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    const create = main(EVENT_FORM_LABELS.create);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(reasonOf(create)).toBe("Read only");
    await user.click(create);
    expect(props.posts.event).not.toHaveBeenCalled();
  });
});

describe("New task", () => {
  it("needs a name and someone it's for, then posts what /task makes", async () => {
    const user = userEvent.setup();
    const { props } = pane("task");
    const create = main(TASK_FORM_LABELS.give);
    expect(reasonOf(create)).toBe(TASK_FORM_WORDS.needsTitle);
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      "Book the venue",
    );
    expect(reasonOf(create)).toBe(TASK_FORM_WORDS.needsPeople);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.addPeople }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Maya Kim/ }));
    expect(
      main(TASK_FORM_LABELS.give).getAttribute("aria-disabled"),
    ).toBeNull();
    await user.click(main(TASK_FORM_LABELS.give));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    // One person's task posts its card, as `/task` makes it.
    expect(props.posts.task).toHaveBeenCalledWith({
      title: "Book the venue",
      assignee_id: "u2",
    });
  });

  it("gives several people a copy each, made without a card", async () => {
    const user = userEvent.setup();
    const { props } = pane("task");
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      "Book the venue",
    );
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.addPeople }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Maya Kim/ }));
    await user.click(screen.getByRole("checkbox", { name: /Elias Brandt/ }));
    await user.click(main(TASK_FORM_LABELS.give));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    expect(props.posts.task).not.toHaveBeenCalled();
    expect(createTask).toHaveBeenCalledWith({
      title: "Book the venue",
      assignee_ids: ["u2", "u1"],
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: TASK_FORM_LABELS.givenNoCard(2),
      }),
    );
  });
});

describe("Find a time, from its own row (#9181)", () => {
  it("is greyed with its reason until it has a title", async () => {
    const user = userEvent.setup();
    const { props } = pane("find_time");
    const post = main(FIND_TIME_FORM_WORDS.send);
    expect(post.getAttribute("aria-disabled")).toBe("true");
    expect(reasonOf(post)).toBe(FIND_TIME_FORM_WORDS.titleNeeded);
    await user.click(post);
    expect(props.posts.findTime).not.toHaveBeenCalled();
  });

  it("opens with no way back to New event, and posts how it ends", async () => {
    const user = userEvent.setup();
    const { props } = pane("find_time");
    expect(
      screen.queryByRole("button", { name: FIND_TIME_FORM_WORDS.backToEvent }),
    ).toBeNull();
    await user.type(
      screen.getByRole("textbox", { name: FIND_TIME_FORM_WORDS.name }),
      "Exec dinner",
    );
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`^${FIND_TIME_FORM_WORDS.onEnd}`),
      }),
    );
    await user.click(
      await screen.findByRole("option", {
        name: FIND_TIME_FORM_WORDS.endings.ask,
      }),
    );
    await user.click(main(FIND_TIME_FORM_WORDS.send));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    expect(
      vi.mocked(props.posts.findTime).mock.calls[0]![0].payload,
    ).toMatchObject({ title: "Exec dinner", on_end: "ask" });
  });
});

describe("Find a time, inside New event", () => {
  it("is New event's first row from a conversation, and posts its vote here", async () => {
    const user = userEvent.setup();
    const { props } = pane("event");
    await user.click(
      screen.getByRole("button", { name: EVENT_FORM_LABELS.findTime }),
    );
    await user.type(
      screen.getByRole("textbox", { name: FIND_TIME_FORM_WORDS.name }),
      "Retreat planning",
    );
    await user.click(main(FIND_TIME_FORM_WORDS.send));
    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    const card = vi.mocked(props.posts.findTime).mock.calls[0]![0];
    expect(card.payload.title).toBe("Retreat planning");
    expect(props.posts.event).not.toHaveBeenCalled();
  });
});

describe("a form's draft", () => {
  it("is kept while the form is away, and says so when it comes back", async () => {
    const user = userEvent.setup();
    const first = pane("task");
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      "Book the venue",
    );
    first.view.unmount();
    pane("task");
    expect(
      (
        screen.getByRole("textbox", {
          name: TASK_FORM_LABELS.name,
        }) as HTMLInputElement
      ).value,
    ).toBe("Book the venue");
    expect(screen.getByRole("status").textContent).toContain(
      UNSAVED_CHANGES_WORDS.draftRestored,
    );
  });

  it("is kept per conversation", async () => {
    const user = userEvent.setup();
    const first = pane("task");
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      "Book the venue",
    );
    first.view.unmount();
    pane("task", { channelId: "c2" });
    expect(
      (
        screen.getByRole("textbox", {
          name: TASK_FORM_LABELS.name,
        }) as HTMLInputElement
      ).value,
    ).toBe("");
  });

  it("asks before the X throws work away, and keeps it on Keep editing", async () => {
    const user = userEvent.setup();
    const { props } = pane("event");
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: UNSAVED_CHANGES_WORDS.keep }),
    );
    expect(props.onDone).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: UNSAVED_CHANGES_WORDS.discard,
      }),
    );
    expect(props.onDone).toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
  });

  it("closes without asking when nothing was written", async () => {
    const user = userEvent.setup();
    const { props } = pane("poll");
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(props.onDone).toHaveBeenCalled();
  });
});

describe("a post on its way", () => {
  function later() {
    let answer: (value: { ok: boolean; error?: string }) => void = () =>
      undefined;
    const promise = new Promise<{ ok: boolean; error?: string }>((resolve) => {
      answer = resolve;
    });
    return { promise, answer };
  }

  it("doesn't close what the member opened after leaving the form", async () => {
    const user = userEvent.setup();
    const pending = later();
    const event = vi.fn(() => pending.promise);
    const { props, view } = pane("event", { posts: { ...posts(), event } });
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    view.unmount();
    await act(async () => pending.answer({ ok: true }));
    expect(props.onDone).not.toHaveBeenCalled();
  });

  it("opens blank meanwhile, so it isn't made twice, and comes back if refused", async () => {
    const user = userEvent.setup();
    const pending = later();
    const event = vi.fn(() => pending.promise);
    const first = pane("event", { posts: { ...posts(), event } });
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter dinner",
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    first.view.unmount();
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
    await act(async () => pending.answer({ ok: false, error: "Paused" }));
    expect(keptCreateDraft<{ name: string }>("u1", "c1", "event")?.name).toBe(
      "Chapter dinner",
    );
  });
});
