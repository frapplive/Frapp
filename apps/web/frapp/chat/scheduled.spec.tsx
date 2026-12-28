import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SCHEDULE_COPY,
  type ScheduledMessage,
  type TaskMentionOption,
} from "@repo/hooks";
import { recordMentionSuggestions, taskMentionToken } from "@repo/validation";
import { ScheduledLine } from "./scheduled";

/**
 * The scheduled line above the box and its list (R15Messages, #4956): how
 * many wait and when the next goes, each row's time, words and why it didn't
 * send, and Edit, Send now and Delete from its More.
 */
const hooks = vi.hoisted(() => ({
  rows: [] as ScheduledMessage[],
  sendNow: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
  threadRootId: undefined as string | null | undefined,
  /** The chapter's names have loaded. */
  named: true,
  /** The one task the `+` list offers, or none with it off. */
  task: null as TaskMentionOption | null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
}));

vi.mock("@repo/hooks/use-scheduled-messages", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useScheduledMessages: (_channel: string, threadRootId?: string | null) => {
    hooks.threadRootId = threadRootId;
    return { data: hooks.rows };
  },
  useSendScheduledMessageNow: () => ({
    mutate: hooks.sendNow,
    isPending: false,
  }),
  useDeleteScheduledMessage: () => ({ mutate: hooks.remove, isPending: false }),
  useUpdateScheduledMessage: () => ({ mutate: hooks.update, isPending: false }),
}));

vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: hooks.task !== null,
    events: false,
    documents: false,
    any: hooks.task !== null,
  }),
  useRecordMentionOptions: (query: string | null, now: Date) => ({
    options:
      query === null || !hooks.task
        ? []
        : recordMentionSuggestions(
            { tasks: [hooks.task], events: [], documents: [] },
            query,
            now,
          ),
    isLoading: false,
  }),
  useRecordMentionLabelFor: () => () => "+Task",
}));

const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";
const TASK_ID = "11111111-1111-4111-8111-111111111111";

vi.mock("@repo/hooks/composer-mentions", () => ({
  useComposerMentions: () => ({
    members: hooks.named
      ? [{ user_id: "u3", display_name: "Maya Kim", avatar_url: null }]
      : [],
    roles: hooks.named
      ? [
          {
            role_id: ROLE_ID,
            name: "Cabinet",
            kind: "role",
            mentionable: true,
            member_count: 6,
          },
        ]
      : [],
    spacedNames: ["Maya Kim"],
    titleOf: () => null,
    avatarFor: () => null,
    avatarTintFor: () => ({ fill: "#333", text: "#eee" }),
  }),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

function row(over: Partial<ScheduledMessage>): ScheduledMessage {
  return {
    id: "s1",
    channel_id: "c1",
    content: "dues close friday",
    mention_picks: null,
    attachments: [],
    reply_to_id: null,
    thread_root_id: null,
    send_at: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    status: "pending",
    failure_reason: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...over,
  };
}

beforeEach(() => {
  hooks.rows = [];
  hooks.named = true;
  hooks.task = null;
  hooks.sendNow.mockReset();
  hooks.remove.mockReset();
  hooks.update.mockReset();
  toast.mockReset();
});
afterEach(cleanup);

const line = () => screen.queryByRole("button", { name: /scheduled message/ });

async function openList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(line()!);
  return screen.findByRole("dialog", { name: SCHEDULE_COPY.list });
}

describe("the scheduled line and its list", () => {
  it("draws nothing while nothing is scheduled", () => {
    render(<ScheduledLine channelId="c1" />);
    expect(line()).not.toBeInTheDocument();
  });

  it("counts what waits, says when the next goes and how many didn't send, and lists them soonest first", async () => {
    const user = userEvent.setup();
    hooks.rows = [
      row({
        id: "late",
        content: "composites in one hour",
        send_at: new Date(Date.now() + 5 * 60 * 60_000).toISOString(),
      }),
      row({ id: "soon", content: "house meeting moved to 8" }),
      row({
        id: "failed",
        content: "photos from formal",
        status: "failed",
        failure_reason: "send_failed",
        send_at: new Date(Date.now() - 60 * 60_000).toISOString(),
      }),
    ];
    render(<ScheduledLine channelId="c1" />);
    expect(line()).toHaveTextContent(/^3 scheduled messages · next /);
    expect(line()).toHaveTextContent(SCHEDULE_COPY.notSent(1));
    const list = await openList(user);
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    // The one that didn't send says so, and still which one it is.
    expect(items[0]).toHaveTextContent("Not sent.photos from formal");
    expect(items[1]).toHaveTextContent("house meeting moved to 8");
    expect(items[2]).toHaveTextContent("composites in one hour");
    expect(list).toHaveTextContent(SCHEDULE_COPY.listNote);
  });

  it("shows only a thread's own with its root", () => {
    render(<ScheduledLine channelId="c1" threadRootId="root" />);
    expect(hooks.threadRootId).toBe("root");
  });

  it("sends one now, which a message that didn't send doesn't offer", async () => {
    const user = userEvent.setup();
    hooks.rows = [
      row({ id: "s1" }),
      row({
        id: "s2",
        status: "failed",
        failure_reason: "send_failed",
        send_at: new Date(Date.now() - 60_000).toISOString(),
      }),
    ];
    hooks.sendNow.mockImplementation(
      (_id: string, handlers: { onSuccess: () => void }) =>
        handlers.onSuccess(),
    );
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    const [failed, pending] = within(list).getAllByRole("button", {
      name: SCHEDULE_COPY.moreFor,
    });
    await user.click(failed!);
    expect(
      screen.queryByRole("menuitem", { name: SCHEDULE_COPY.sendNow }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(pending!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.sendNow }),
    );
    expect(hooks.sendNow).toHaveBeenCalledWith("s1", expect.anything());
    expect(toast).toHaveBeenCalledWith({ line: SCHEDULE_COPY.sent });
  });

  it("deletes one once it is confirmed", async () => {
    const user = userEvent.setup();
    hooks.rows = [row({ id: "s1" })];
    hooks.remove.mockImplementation(
      (_id: string, handlers: { onSuccess: () => void }) =>
        handlers.onSuccess(),
    );
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.delete }),
    );
    const confirm = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.deleteTitle,
    });
    expect(hooks.remove).not.toHaveBeenCalled();
    await user.click(
      within(confirm).getByRole("button", { name: SCHEDULE_COPY.delete }),
    );
    expect(hooks.remove).toHaveBeenCalledWith("s1", expect.anything());
  });

  it("edits the words with the @ list, keeping the stored picks and sending a role by its id", async () => {
    const user = userEvent.setup();
    const stored = { user_id: "u3", label: "Maya Kim" };
    hooks.rows = [
      row({ id: "s1", content: "ask @Maya Kim", mention_picks: [stored] }),
    ];
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.editTitle,
    });
    const field = within(dialog).getByRole("textbox", {
      name: SCHEDULE_COPY.message,
    });
    expect(field).toHaveValue("ask @Maya Kim");
    await user.type(field, " and @cab");
    await user.click(screen.getByRole("option", { name: /Cabinet/ }));
    await user.click(
      within(dialog).getByRole("button", { name: SCHEDULE_COPY.save }),
    );
    expect(hooks.update).toHaveBeenCalledWith(
      {
        id: "s1",
        content: "ask @Maya Kim and @Cabinet ",
        mentionPicks: [stored],
        rolePicks: [{ kind: "role", id: ROLE_ID, label: "Cabinet" }],
      },
      expect.anything(),
    );
  });

  it("keeps a link picked before the chapter's names come in (#8791)", async () => {
    hooks.named = false;
    hooks.task = {
      id: TASK_ID,
      title: "Ride list",
      done: false,
      due_date: null,
      due_at: null,
      status: "TODO",
      assignee_id: null,
      assignee_name: null,
    };
    hooks.rows = [row({ id: "s1", content: "see" })];
    const user = userEvent.setup();
    const { rerender } = render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.editTitle,
    });
    await user.type(
      within(dialog).getByRole("textbox", { name: SCHEDULE_COPY.message }),
      " +ri",
    );
    await user.click(screen.getByRole("option", { name: /Ride list/ }));
    hooks.named = true;
    rerender(<ScheduledLine channelId="c1" />);
    await user.click(
      within(dialog).getByRole("button", { name: SCHEDULE_COPY.save }),
    );
    expect(hooks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        content: `see ${taskMentionToken(TASK_ID)} `,
      }),
      expect.anything(),
    );
  });

  it("says in an error toast that an edit didn't save, and keeps it open", async () => {
    const user = userEvent.setup();
    hooks.rows = [row({ id: "s1" })];
    hooks.update.mockImplementation(
      (_input: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError(new TypeError("Failed to fetch")),
    );
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.editTitle,
    });
    await user.type(
      within(dialog).getByRole("textbox", { name: SCHEDULE_COPY.message }),
      " at six",
    );
    await user.click(
      within(dialog).getByRole("button", { name: SCHEDULE_COPY.save }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(`${SCHEDULE_COPY.couldntSave}. `),
        retry: expect.any(Function),
      }),
    );
    expect(dialog).toBeInTheDocument();
  });

  it("opens a message that didn't send with its time empty, which sends it once saved", async () => {
    const user = userEvent.setup();
    hooks.rows = [
      row({ id: "s1", status: "failed", failure_reason: "send_failed" }),
    ];
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);
    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.editTitle,
    });
    expect(dialog).toHaveTextContent(SCHEDULE_COPY.sendAtOnce);
    await user.click(
      within(dialog).getByRole("button", { name: SCHEDULE_COPY.save }),
    );
    // Nothing changed but the time it goes: at once, so no time is sent.
    await waitFor(() =>
      expect(hooks.update).toHaveBeenCalledWith(
        { id: "s1" },
        expect.anything(),
      ),
    );
  });

  it("closes Edit on Escape when untouched and asks before discarding edited words", async () => {
    const user = userEvent.setup();
    hooks.rows = [row({ id: "s1", content: "dues close friday" })];
    render(<ScheduledLine channelId="c1" />);
    const list = await openList(user);

    await user.click(
      within(list).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    await screen.findByRole("dialog", { name: SCHEDULE_COPY.editTitle });
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: SCHEDULE_COPY.editTitle }),
    ).not.toBeInTheDocument();

    const listAgain =
      screen.queryByRole("dialog", { name: SCHEDULE_COPY.list }) ??
      (await openList(user));
    await user.click(
      within(listAgain).getByRole("button", { name: SCHEDULE_COPY.moreFor }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.edit }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.editTitle,
    });
    await user.type(
      within(dialog).getByRole("textbox", { name: SCHEDULE_COPY.message }),
      " night",
    );
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
