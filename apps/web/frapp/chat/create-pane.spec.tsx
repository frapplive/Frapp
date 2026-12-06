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
import { CreatePane, type CreatePosts } from "./create-pane";

/**
 * The plus's forms (#6450 step 3c): each posts what today's plus posts, is
 * greyed with its reason until it is ready, keeps its draft while it is
 * away, and asks before its X throws work away.
 */
const chapter = vi.hoisted(() => ({
  data: { enabled_modules: {} } as Record<string, unknown>,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentChapter: () => ({
    data: chapter.data,
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
  }),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  toast,
}));

function posts(): CreatePosts {
  return {
    poll: vi.fn(async () => ({ ok: true as const })),
    event: vi.fn(async () => ({ ok: true })),
    task: vi.fn(async () => ({ ok: true })),
  };
}

function pane(
  kind: "poll" | "event" | "task",
  overrides: Partial<Parameters<typeof CreatePane>[0]> = {},
) {
  const props = {
    kind,
    channelId: "c1",
    viewerId: "u1",
    posts: posts(),
    canCloseEarly: true,
    onClose: vi.fn(),
    ...overrides,
  };
  return { props, view: render(<CreatePane {...props} />) };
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
  chapter.data = { enabled_modules: {} };
  forgetCreateDrafts();
  toast.mockReset();
});
afterEach(cleanup);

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
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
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
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Offline queue is full",
    );
    expect(props.onClose).not.toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "poll")).toBeDefined();
  });

  it("offers Doesn't close only to a member who could close it", async () => {
    const user = userEvent.setup();
    pane("poll", { canCloseEarly: false });
    await user.click(screen.getByRole("button", { name: /Closes/ }));
    expect(screen.queryByRole("option", { name: /Doesn't close/ })).toBeNull();
    expect(screen.getByRole("option", { name: /1 week/ })).toBeTruthy();
  });
});

describe("New event", () => {
  it("starts at the next hour for an hour, and posts what /event makes", async () => {
    const user = userEvent.setup();
    const { props } = pane("event");
    const create = main(CREATE_CARD_WORDS.createEvent);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    // Ready, it drops its hover word, which draws the button afresh.
    expect(reasonOf(main(CREATE_CARD_WORDS.createEvent))).toBeNull();
    await user.click(main(CREATE_CARD_WORDS.createEvent));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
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
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    await user.click(main(CREATE_CARD_WORDS.createEvent));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    // It stays until closed: missed, the event gets made twice.
    expect(toast).toHaveBeenCalledWith({
      line: CREATE_CARD_WORDS.eventUnconfirmed,
      lasting: true,
    });
  });

  it("is held with the reason while the chapter's subscription doesn't allow it", async () => {
    const user = userEvent.setup();
    chapter.data = { enabled_modules: {}, subscription_status: "canceled" };
    const { props } = pane("event");
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    const create = main(CREATE_CARD_WORDS.createEvent);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(reasonOf(create)).not.toBeNull();
    await user.click(create);
    expect(props.posts.event).not.toHaveBeenCalled();
  });
});

describe("New task", () => {
  it("needs a name and someone it's for, then posts what /task makes", async () => {
    const user = userEvent.setup();
    const { props } = pane("task");
    const create = main(CREATE_CARD_WORDS.createTask);
    expect(reasonOf(create)).toBe(CREATE_CARD_WORDS.needsTaskName);
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.taskName }),
      "Book the venue",
    );
    expect(reasonOf(create)).toBe(CREATE_CARD_WORDS.needsAssignee);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    await user.click(screen.getByRole("button", { name: /Assigned to/ }));
    await user.click(screen.getByRole("option", { name: /Maya Kim/ }));
    expect(
      main(CREATE_CARD_WORDS.createTask).getAttribute("aria-disabled"),
    ).toBeNull();
    await user.click(main(CREATE_CARD_WORDS.createTask));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    expect(props.posts.task).toHaveBeenCalledWith({
      title: "Book the venue",
      assignee_id: "u2",
      due_date: null,
    });
  });

  it("names you among the people it can be for", async () => {
    const user = userEvent.setup();
    pane("task");
    await user.click(screen.getByRole("button", { name: /Assigned to/ }));
    expect(
      screen.getByRole("option", { name: /Elias Brandt \(you\)/ }),
    ).toBeTruthy();
  });
});

describe("a form's draft (principle 21)", () => {
  it("is kept while the form is away, and says so when it comes back", async () => {
    const user = userEvent.setup();
    const first = pane("task");
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.taskName }),
      "Book the venue",
    );
    first.view.unmount();
    pane("task");
    expect(
      (
        screen.getByRole("textbox", {
          name: CREATE_CARD_WORDS.taskName,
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
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.taskName }),
      "Book the venue",
    );
    first.view.unmount();
    pane("task", { channelId: "c2" });
    expect(
      (
        screen.getByRole("textbox", {
          name: CREATE_CARD_WORDS.taskName,
        }) as HTMLInputElement
      ).value,
    ).toBe("");
  });

  it("asks before the X throws work away, and keeps it on Keep editing", async () => {
    const user = userEvent.setup();
    const { props } = pane("event");
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: UNSAVED_CHANGES_WORDS.keep }),
    );
    expect(props.onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: UNSAVED_CHANGES_WORDS.discard,
      }),
    );
    expect(props.onClose).toHaveBeenCalled();
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
  });

  it("closes without asking when nothing was written", async () => {
    const user = userEvent.setup();
    const { props } = pane("poll");
    await user.click(screen.getByRole("button", { name: /^Close New/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe("a post on its way (principle 21)", () => {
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
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    await user.click(main(CREATE_CARD_WORDS.createEvent));
    view.unmount();
    await act(async () => pending.answer({ ok: true }));
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("opens blank meanwhile, so it isn't made twice, and comes back if refused", async () => {
    const user = userEvent.setup();
    const pending = later();
    const event = vi.fn(() => pending.promise);
    const first = pane("event", { posts: { ...posts(), event } });
    await user.type(
      screen.getByRole("textbox", { name: CREATE_CARD_WORDS.eventName }),
      "Chapter dinner",
    );
    await user.click(main(CREATE_CARD_WORDS.createEvent));
    first.view.unmount();
    expect(keptCreateDraft("u1", "c1", "event")).toBeUndefined();
    await act(async () => pending.answer({ ok: false, error: "Paused" }));
    expect(keptCreateDraft<{ name: string }>("u1", "c1", "event")?.name).toBe(
      "Chapter dinner",
    );
  });
});
