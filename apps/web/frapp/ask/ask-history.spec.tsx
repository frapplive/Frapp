import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as object[],
  pending: false,
  failed: false,
  refetch: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
  get: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAskConversations: () => ({
    data: state.pending ? undefined : state.rows,
    isPending: state.pending,
    isError: state.failed,
    error: state.failed ? new Error("down") : null,
    isFetching: false,
    refetch: state.refetch,
  }),
  useRenameAskConversation: () => ({ mutate: state.rename }),
  useDeleteAskConversation: () => ({ mutate: state.remove, isPending: false }),
}));

import { FrappClientProvider } from "@repo/hooks";
import { AskHistoryPane } from "./ask-history";

/** A moment today, at the given local hour. */
function today(hour: number, minute = 0): string {
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  return at.toISOString();
}

function daysAgo(days: number, hour = 12): string {
  const at = new Date();
  at.setDate(at.getDate() - days);
  at.setHours(hour, 0, 0, 0);
  return at.toISOString();
}

function row(
  id: string,
  title: string,
  last_opened_at: string,
  extra: { questions?: number; made?: string[] } = {},
) {
  return {
    id,
    title,
    created_at: last_opened_at,
    updated_at: last_opened_at,
    last_opened_at,
    questions: extra.questions ?? 1,
    made: extra.made ?? [],
  };
}

function draw(currentId: string | null = null) {
  const props = {
    currentId,
    onBack: vi.fn(),
    onNew: vi.fn(),
    onOpen: vi.fn(),
    onCurrentDeleted: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(
    <FrappClientProvider client={{ GET: state.get } as never} chapterId="c-1">
      <QueryClientProvider client={new QueryClient()}>
        <AskHistoryPane {...props} />
      </QueryClientProvider>
    </FrappClientProvider>,
  );
  return { ...props, unmount: view.unmount };
}

describe("Ask History on the web (R11History, #7369)", () => {
  beforeEach(() => {
    state.rows = [];
    state.pending = false;
    state.failed = false;
    for (const mock of [
      state.refetch,
      state.rename,
      state.remove,
      state.get,
      toast,
    ]) {
      mock.mockReset();
    }
  });

  it("reads Frapp Intelligence › History, and its first step goes back", async () => {
    const props = draw();
    expect(
      screen.getByRole("heading", { level: 1, name: "History" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Frapp Intelligence/ }),
    );
    expect(props.onBack).toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "New conversation" }),
    );
    expect(props.onNew).toHaveBeenCalled();
  });

  it("says when there is nothing yet, and for how long chats are kept (R15Ask)", () => {
    draw();
    expect(screen.getByText("No conversations yet")).toBeInTheDocument();
    expect(
      screen.getByText("Kept for 90 days. Only you can see these."),
    ).toBeInTheDocument();
  });

  it("groups chats by day, each with its time, its questions and what it made", () => {
    state.rows = [
      row("c1", "who still owes service hours", today(9, 12), {
        questions: 2,
      }),
      row("c2", "make a cabinet meeting sunday at 8", daysAgo(1, 21), {
        questions: 6,
        made: ["event"],
      }),
      row("c3", "summarize the last chapter minutes", daysAgo(20, 22), {
        questions: 1,
        made: ["task", "points"],
      }),
    ];
    draw();
    const todaySection = screen.getByRole("region", { name: "Today" });
    expect(
      within(todaySection).getByText("who still owes service hours"),
    ).toBeInTheDocument();
    expect(within(todaySection).getByText(/· 2 questions$/)).toBeInTheDocument();
    const yesterday = screen.getByRole("region", { name: "Yesterday" });
    expect(within(yesterday).getByText("Made an event")).toBeInTheDocument();
    const older = screen.getAllByRole("region").at(-1)!;
    expect(within(older).getByText(/· 1 question$/)).toBeInTheDocument();
    expect(within(older).getByText("Made a task")).toBeInTheDocument();
    expect(within(older).getByText("Gave points")).toBeInTheDocument();
    // No search until there are more than 15.
    expect(screen.queryByPlaceholderText("Search conversations")).toBeNull();
  });

  it("opens a chat: reads it and hands it to the page", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    const chat = { id: "c1", title: "who still owes service hours", turns: [] };
    state.get.mockResolvedValue({ data: chat, error: undefined });
    const props = draw();
    await userEvent.click(
      screen.getByRole("button", { name: "who still owes service hours" }),
    );
    expect(state.get).toHaveBeenCalledWith(
      "/v1/ai/ask/conversations/{id}",
      expect.objectContaining({ params: { path: { id: "c1" } } }),
    );
    expect(props.onOpen).toHaveBeenCalledWith(chat);
  });

  it("says when a chat was deleted elsewhere, and when it could not be read", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    state.get.mockResolvedValueOnce({
      data: undefined,
      error: { statusCode: 404, code: "ai.ask.conversation.not_found" },
    });
    const props = draw();
    const title = () =>
      screen.getByRole("button", { name: "who still owes service hours" });
    await userEvent.click(title());
    expect(
      await screen.findByText("This conversation is no longer here."),
    ).toBeInTheDocument();
    expect(props.onOpen).not.toHaveBeenCalled();

    state.get.mockResolvedValueOnce({
      data: undefined,
      error: { statusCode: 500 },
    });
    await userEvent.click(title());
    expect(
      await screen.findByText("This conversation couldn't open."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("a chat still opening when the member starts a new conversation never opens", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    let finish: (value: unknown) => void = () => undefined;
    state.get.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const props = draw();
    await userEvent.click(
      screen.getByRole("button", { name: "who still owes service hours" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "New conversation" }),
    );
    expect(props.onNew).toHaveBeenCalled();
    finish({ data: { id: "c1", turns: [] }, error: undefined });
    await Promise.resolve();
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("renames a chat where it stands, on Enter", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const name = screen.getByRole("textbox", { name: "Conversation name" });
    expect(name).toHaveAttribute("maxLength", "80");
    await userEvent.clear(name);
    await userEvent.type(name, "service hours{Enter}");
    expect(state.rename).toHaveBeenCalledTimes(1);
    expect(state.rename.mock.calls[0]![0]).toEqual({
      id: "c1",
      title: "service hours",
    });
  });

  it("asks before deleting, names the chat, and starts over when it was the open one", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    state.remove.mockImplementation(
      (_id: string, options: { onSuccess: () => void }) => options.onSuccess(),
    );
    const props = draw("c1");
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete conversation" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this conversation?",
    });
    expect(
      within(dialog).getByText(
        "“who still owes service hours” leaves your History. Anything Frapp made for you stays.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(state.remove.mock.calls[0]![0]).toBe("c1");
    expect(props.onCurrentDeleted).toHaveBeenCalled();
  });

  it("offers search past 15 chats, by the words of their names (#4704)", async () => {
    state.rows = Array.from({ length: 16 }, (_, index) =>
      row(`c${index}`, index === 3 ? "formal bus booking" : `chat ${index}`, today(9)),
    );
    draw();
    const search = screen.getByPlaceholderText("Search conversations");
    await userEvent.type(search, "bus");
    expect(screen.getByText("formal bus booking")).toBeInTheDocument();
    expect(screen.queryByText("chat 1")).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "zebra");
    expect(screen.getByText("No conversations match")).toBeInTheDocument();
  });

  it("says when the list could not load, with Try again", async () => {
    state.failed = true;
    draw();
    expect(screen.getByText("History couldn't load.")).toBeInTheDocument();
  });
});
