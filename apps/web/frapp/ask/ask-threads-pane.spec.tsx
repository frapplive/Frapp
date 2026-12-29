import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import type { AskThreadRow } from "@repo/hooks";
import { WEB_PRESS_NAME_ATTRIBUTE } from "@repo/observability";

const state = vi.hoisted(() => ({
  rows: [] as AskThreadRow[],
  pending: false,
  failed: false,
  down: new Error("down"),
  removing: false,
  rename: vi.fn(),
  remove: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreadRows: () => ({
    rows: state.rows,
    isPending: state.pending,
    isError: state.failed,
    error: state.failed ? state.down : null,
    isFetching: false,
    refetch: () => undefined,
    reads: state.failed ? "missing" : "in",
  }),
}));
vi.mock("@repo/hooks/use-ask-history", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ask-history")>()),
  useRenameAskConversation: () => ({
    mutateAsync: state.rename,
    isPending: false,
  }),
  useDeleteAskConversation: () => ({
    mutate: state.remove,
    isPending: state.removing,
  }),
}));

import { AskThreadsPane } from "./ask-threads-pane";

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
  updatedAt: string,
  extra: Partial<AskThreadRow> = {},
): AskThreadRow {
  return {
    key: `key-${id}`,
    conversationId: id,
    title,
    updatedAt,
    questions: 1,
    made: [],
    ...extra,
  };
}

function draw(over: Partial<Parameters<typeof AskThreadsPane>[0]> = {}) {
  const props = {
    currentKey: "key-other",
    back: { to: "Frapp Intelligence", onBack: vi.fn() },
    onNew: vi.fn(),
    onOpen: vi.fn(),
    onDeleted: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  return { props, ...render(<AskThreadsPane {...props} />) };
}

describe("All threads on the web (R11History, #7369, #8548)", () => {
  beforeEach(() => {
    state.rows = [];
    state.pending = false;
    state.failed = false;
    state.removing = false;
    for (const mock of [state.rename, state.remove, toast]) {
      mock.mockReset();
    }
  });

  it("is named All threads, goes back to the thread it came from, starts a new one, and closes", async () => {
    const { props } = draw();
    expect(
      screen.getByRole("heading", { level: 1, name: "All threads" }),
    ).toBeInTheDocument();
    // Escape and the first Tab are the pane's as it opens.
    expect(screen.getByRole("region", { name: "All threads" })).toHaveFocus();
    await userEvent.click(
      screen.getByRole("button", { name: /Frapp Intelligence/ }),
    );
    expect(props.back.onBack).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(props.back.onBack).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: "New thread" }));
    expect(props.onNew).toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Close All threads" }),
    );
    expect(props.onClose).toHaveBeenCalled();
  });

  it("records a row under a fixed name, never its thread's title", () => {
    state.rows = [row("c1", "who still owes service hours", today(9, 12))];
    const { container } = draw();
    const names = [
      ...container.querySelectorAll(`[${WEB_PRESS_NAME_ATTRIBUTE}]`),
    ].map((element) => element.getAttribute(WEB_PRESS_NAME_ATTRIBUTE));
    expect(names).toContain("All threads row");
    expect(names.join()).not.toMatch(/service hours/);
  });

  it("has back as its one way out in a window too narrow for both", () => {
    draw({ onClose: undefined });
    expect(
      screen.queryByRole("button", { name: "Close All threads" }),
    ).toBeNull();
  });

  it("shows its empty place when there is nothing yet (#9088)", () => {
    draw();
    expect(screen.getByText(EMPTY_PLACES.askThreads.line)).toBeInTheDocument();
  });

  it("groups threads by day, each with its time, its questions and what it made", () => {
    state.rows = [
      row("c1", "who still owes service hours", today(9, 12), {
        questions: 2,
      }),
      row("c2", "make a cabinet meeting sunday at 8", daysAgo(1, 21), {
        questions: 6,
        made: ["event"],
      }),
      row("c3", "summarize the last chapter minutes", daysAgo(20, 22), {
        made: ["task", "points"],
      }),
    ];
    draw();
    const todaySection = screen.getByRole("region", { name: "Today" });
    expect(
      within(todaySection).getByText("who still owes service hours"),
    ).toBeInTheDocument();
    expect(
      within(todaySection).getByText(/· 2 questions$/),
    ).toBeInTheDocument();
    const yesterday = screen.getByRole("region", { name: "Yesterday" });
    expect(within(yesterday).getByText("Made an event")).toBeInTheDocument();
    const older = screen.getAllByRole("region").at(-1)!;
    expect(within(older).getByText(/· 1 question$/)).toBeInTheDocument();
    expect(within(older).getByText("Made a task")).toBeInTheDocument();
    expect(within(older).getByText("Gave points")).toBeInTheDocument();
    // No search until there are more than 15.
    expect(screen.queryByPlaceholderText("Search threads")).toBeNull();
  });

  it("opens a thread, and marks the one it was opened from", async () => {
    const other = row("c2", "when is formal", today(8));
    state.rows = [row("c1", "who still owes service hours", today(9)), other];
    const { props } = draw({ currentKey: "key-c1" });
    expect(
      screen
        .getByRole("button", { name: "who still owes service hours" })
        .closest('[role="listitem"]'),
    ).toHaveAttribute("aria-current", "true");
    await userEvent.click(
      screen.getByRole("button", { name: "when is formal" }),
    );
    expect(props.onOpen).toHaveBeenCalledWith(other);
  });

  it("offers no menu on a thread the server has not kept yet", () => {
    state.rows = [
      row("c1", "when is formal", today(9), { conversationId: null }),
    ];
    draw();
    expect(screen.getByText("when is formal")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("renames a thread where it stands, on Enter", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const name = screen.getByRole("textbox", { name: "Thread name" });
    expect(name).toHaveAttribute("maxLength", "80");
    await userEvent.clear(name);
    await userEvent.type(name, "service hours{Enter}");
    expect(state.rename).toHaveBeenCalledTimes(1);
    expect(state.rename.mock.calls[0]![0]).toEqual({
      id: "c1",
      title: "service hours",
    });
    // The field is gone, so Escape is the pane's again.
    expect(screen.getByRole("region", { name: "All threads" })).toHaveFocus();
  });

  it("puts the name back and says why when it couldn't be saved", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    state.rename.mockRejectedValue(new TypeError("Failed to fetch"));
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Thread name" }),
      "service hours{Enter}",
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't rename it. No connection.",
        tone: "error",
      }),
    );
    expect(screen.getByText("who still owes service hours")).toBeVisible();
  });

  it("can't be called off once the thread is being deleted", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    state.removing = true;
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete thread" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete this thread?" });
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(dialog).toBeInTheDocument();
  });

  it("asks before deleting, names the thread, and says which one went", async () => {
    state.rows = [row("c1", "who still owes service hours", today(9))];
    state.remove.mockImplementation(
      (_id: string, options: { onSuccess: () => void }) => options.onSuccess(),
    );
    const { props } = draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for who still owes service hours",
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete thread" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this thread?",
    });
    expect(
      within(dialog).getByText("Anything Frapp made for you stays."),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.remove.mock.calls[0]![0]).toBe("c1");
    expect(props.onDeleted).toHaveBeenCalledWith("key-c1");
    expect(screen.getByRole("region", { name: "All threads" })).toHaveFocus();
  });

  it("offers search past 15 threads, by the words of their names (#4704)", async () => {
    state.rows = Array.from({ length: 16 }, (_, index) =>
      row(
        `c${index}`,
        index === 3 ? "formal bus booking" : `chat ${index}`,
        today(9),
      ),
    );
    draw();
    const search = screen.getByPlaceholderText("Search threads");
    await userEvent.type(search, "bus");
    expect(screen.getByText("formal bus booking")).toBeInTheDocument();
    expect(screen.queryByText("chat 1")).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "zebra");
    expect(screen.getByText('Nothing for "zebra"')).toBeInTheDocument();
  });

  it("says when the list could not load, over the threads this browser holds", () => {
    state.failed = true;
    state.rows = [
      row("c1", "when is formal", today(9), { conversationId: null }),
    ];
    draw();
    expect(screen.getByText("Your threads couldn't load.")).toBeInTheDocument();
    expect(screen.getByText("when is formal")).toBeInTheDocument();
  });
});
