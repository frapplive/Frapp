import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskThreadRow } from "@repo/hooks";
import type { ReadsState } from "@repo/hooks/first-try";
import { HomePlacesProvider } from "@repo/hooks/home-places";
import type { ShellPanelView } from "./shell-panel";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  /** Where the reads behind `access` stand, and the threads'. */
  accessReads: "in" as ReadsState,
  reads: "in" as ReadsState,
  chapter: { name: "Demo" } as object | null,
  rows: [] as AskThreadRow[],
  view: null as ShellPanelView | null,
  read: vi.fn(),
  startThread: vi.fn(),
  openThread: vi.fn(),
}));

vi.mock("../ask/ask-host", () => ({
  useAskHost: () => ({ access: state.access, reads: state.accessReads }),
}));
vi.mock("./shell-panel", () => ({
  useShellPanel: () => state,
  useShellPanelView: () => state.view,
}));
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({ chapter: state.chapter }),
}));
vi.mock("@repo/hooks", () => ({
  useAskThreadRows: () => {
    state.read();
    return { rows: state.rows, reads: state.reads };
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
    state.accessReads = "in";
    state.reads = "in";
    state.chapter = { name: "Demo" };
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
      expect(container.firstChild).toBeEmptyDOMElement();
      unmount();
    }
    expect(state.read).not.toHaveBeenCalled();
  });

  // The review of #8548: with no place held, the channels jumped as it came.
  it("holds the room it had last time until its reads are in, and lets a first visit's channels go once they are", () => {
    const landed = vi.fn();
    const draw = () => {
      const { container, unmount } = render(
        <HomePlacesProvider
          value={{
            held: { ask: 120 },
            settled: () => undefined,
            waiting: false,
            landed,
          }}
        >
          <AskRows />
        </HomePlacesProvider>,
      );
      const room = (container.firstChild as HTMLElement).style.minHeight;
      unmount();
      return room;
    };
    state.access = "unknown";
    state.accessReads = "coming";
    expect(draw()).toBe("120px");
    state.access = "yes";
    state.reads = "coming";
    expect(draw()).toBe("120px");
    // Which chapter this is isn't known yet, so nothing was asked.
    state.access = "unknown";
    state.accessReads = "missing";
    state.chapter = null;
    expect(draw()).toBe("120px");
    expect(landed).not.toHaveBeenCalled();
    // A read that failed holds nothing back.
    state.chapter = { name: "Demo" };
    expect(draw()).toBe("");
    expect(landed).toHaveBeenLastCalledWith("ask");
    state.access = "no";
    state.accessReads = "in";
    expect(draw()).toBe("");
    expect(landed).toHaveBeenCalledTimes(2);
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
