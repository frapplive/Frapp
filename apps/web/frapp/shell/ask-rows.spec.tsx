import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskThreadRow } from "@repo/hooks";
import type { ShellPanelView } from "./shell-panel";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  rows: [] as AskThreadRow[],
  view: null as ShellPanelView | null,
  read: vi.fn(),
  startThread: vi.fn(),
  openThread: vi.fn(),
}));

vi.mock("../ask/ask-host", () => ({
  useAskHost: () => ({ access: state.access }),
}));
vi.mock("./shell-panel", () => ({
  useShellPanel: () => state,
  useShellPanelView: () => state.view,
}));
vi.mock("@repo/hooks", () => ({
  useAskThreadRows: () => {
    state.read();
    return { rows: state.rows };
  },
}));

import { AskRows } from "./ask-rows";

const thread = (id: string, title: string): AskThreadRow => ({
  key: `key-${id}`,
  conversationId: id,
  title,
  updatedAt: "2026-12-22T12:00:00Z",
  questions: 1,
  made: [],
});
const mark = () =>
  screen.getByRole("button", { name: "Frapp Intelligence, new thread" });
const threads = () =>
  within(
    screen.getByRole("list", { name: "Your latest threads" }),
  ).getAllByRole("button");
/** Every row held as what the panel shows, by its words. */
const lit = () =>
  screen
    .getAllByRole("button")
    .filter((row) => row.getAttribute("aria-current") === "true")
    .map((row) => row.textContent);

/** Frapp Intelligence over the channels (#8548). */
describe("AskRows", () => {
  beforeEach(() => {
    state.access = "yes";
    state.view = null;
    state.rows = [
      thread("c1", "who still owes hours"),
      thread("c2", "when is formal"),
      thread("c3", "last week's minutes"),
      thread("c4", "an older one"),
    ];
    state.read.mockReset();
    state.startThread.mockReset();
    state.openThread.mockReset();
  });

  it("draws nothing, and reads nothing, for a member without it or while that isn't known", () => {
    for (const access of ["no", "unknown"] as const) {
      state.access = access;
      const { container, unmount } = render(<AskRows />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    expect(state.read).not.toHaveBeenCalled();
  });

  it("starts a thread from its mark, with the newest three under it", async () => {
    render(<AskRows />);
    await userEvent.click(mark());
    expect(state.startThread).toHaveBeenCalledWith();
    expect(threads().map((row) => row.textContent)).toEqual([
      "who still owes hours",
      "when is formal",
      "last week's minutes",
    ]);
    await userEvent.click(threads()[1]!);
    expect(state.openThread).toHaveBeenCalledWith(state.rows[1]);
    // The words are the member's own, so no press is recorded under them.
    for (const row of threads()) {
      expect(row.outerHTML).toContain("Frapp Intelligence thread");
    }
  });

  it("has no list under the mark before the first thread", () => {
    state.rows = [];
    render(<AskRows />);
    expect(mark()).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it.each<[string, ShellPanelView | null, string[]]>([
    ["nothing while the panel is closed", null, []],
    ["nothing while New shows", { kind: "new" }, []],
    [
      "the thread that shows",
      { kind: "thread", key: "key-c2" },
      ["when is formal"],
    ],
    [
      "the mark for a new thread",
      { kind: "thread", key: "key-new" },
      ["Frapp Intelligence"],
    ],
    [
      "the mark for a thread too old to be listed",
      { kind: "thread", key: "key-c4" },
      ["Frapp Intelligence"],
    ],
    [
      "the mark for All threads",
      { kind: "threads", from: "key-c2" },
      ["Frapp Intelligence"],
    ],
  ])("holds %s", (_what, view, expected) => {
    state.view = view;
    render(<AskRows />);
    expect(lit()).toEqual(expected);
  });
});
