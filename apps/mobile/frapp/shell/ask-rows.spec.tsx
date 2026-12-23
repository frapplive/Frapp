import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskThreadRow } from "@repo/hooks";
import type { ReadsState } from "@repo/hooks/first-try";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  rows: [] as AskThreadRow[],
  /** Where the reads behind `access` stand, and the threads'. */
  accessReads: "in" as ReadsState,
  reads: "in" as ReadsState,
  chapter: { name: "Demo" } as object | null,
  /** Whether the list was asked for. */
  enabled: [] as boolean[],
  startThread: vi.fn(() => "t-new"),
  openThread: vi.fn((row: { key: string }) => row.key),
  place: null as { part: string; state: ReadsState } | null,
}));

vi.mock("../ask/ask-access", () => ({
  useMayAsk: () => state.access,
  useMayAskReads: () => state.accessReads,
}));
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({ chapter: state.chapter }),
}));
// The height it holds while it is on its way has its own spec (`home-place`).
vi.mock("../chat/home-place", () => ({
  HomePlace: ({
    part,
    state: reads,
    children,
  }: {
    part: string;
    state: ReadsState;
    children: React.ReactNode;
  }) => {
    state.place = { part, state: reads };
    return children;
  },
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: null }),
  useAskThreads: () => ({
    startThread: state.startThread,
    openThread: state.openThread,
  }),
  useAskThreadRows: ({ enabled }: { enabled: boolean }) => {
    state.enabled.push(enabled);
    return {
      rows: enabled ? state.rows : [],
      reads: state.reads,
    };
  },
}));

import { ASK_THREADS_COPY } from "@repo/validation";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { AskRows } from "./ask-rows";
import { askThreadPath } from "./places";

const row = (key: string, title: string): AskThreadRow => ({
  key,
  conversationId: `c-${key}`,
  title,
  updatedAt: "2026-12-22T18:00:00Z",
  questions: 1,
  made: [],
});

/** Frapp Intelligence in the chat list (#8548). Made-up threads throughout. */
describe("Frapp Intelligence in the chat list on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const open = vi.fn<(path: string) => void>();

  beforeEach(() => {
    vi.clearAllMocks();
    state.access = "yes";
    state.rows = [
      row("t3", "formal dates"),
      row("t2", "the van"),
      row("t1", "service hours"),
    ];
    state.accessReads = "in";
    state.reads = "in";
    state.chapter = { name: "Demo" };
    state.enabled = [];
    state.place = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskRows onOpenPath={open} />
        </FrappUi>,
      );
    });
  };
  const presses = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string) => {
    const node = presses().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("draws its row, then the member's newest two threads", async () => {
    await draw();
    expect(presses().map((node) => node.props.accessibilityLabel)).toEqual([
      ASK_THREADS_COPY.row,
      "formal dates",
      "the van",
    ]);
  });

  it("starts a new thread from its row", async () => {
    await draw();
    await press(ASK_THREADS_COPY.row);
    expect(state.startThread).toHaveBeenCalledWith();
    expect(open).toHaveBeenCalledWith(askThreadPath("t-new"));
  });

  it("opens the thread pressed", async () => {
    await draw();
    await press("the van");
    expect(state.openThread).toHaveBeenCalledWith(state.rows[1]);
    expect(open).toHaveBeenCalledWith(askThreadPath("t2"));
  });

  it("is its row alone with no threads", async () => {
    state.rows = [];
    await draw();
    expect(presses()).toHaveLength(1);
  });

  it("records its presses under fixed names, never a thread's title", async () => {
    await draw();
    expect(pressNames(tree!.root)).toEqual([
      "Frapp Intelligence row",
      "Frapp Intelligence thread",
      "Frapp Intelligence thread",
    ]);
  });

  it("draws nothing, and reads nothing, for a member without it", async () => {
    state.access = "no";
    await draw();
    expect(screenText(tree!)).toBe("");
    expect(state.enabled).not.toContain(true);
    // The channels wait on nothing.
    expect(state.place).toEqual({ part: "ask", state: "in" });
  });

  it("holds its place until it is known whether the member has it, and what threads", async () => {
    state.access = "unknown";
    state.accessReads = "coming";
    await draw();
    expect(screenText(tree!)).toBe("");
    expect(state.place?.state).toBe("coming");
    act(() => tree!.unmount());
    state.access = "yes";
    state.rows = [];
    state.reads = "coming";
    await draw();
    expect(state.place?.state).toBe("coming");
    act(() => tree!.unmount());
    // Which chapter this is isn't known yet, so nothing was asked.
    state.access = "unknown";
    state.accessReads = "missing";
    state.chapter = null;
    await draw();
    expect(state.place?.state).toBe("coming");
  });

  // The review of #8548: offline, its bars never went.
  it("holds nothing back when a read behind it failed", async () => {
    state.access = "unknown";
    state.accessReads = "missing";
    await draw();
    expect(state.place?.state).toBe("missing");
  });

  it("keeps its row when the threads couldn't be read", async () => {
    state.rows = [];
    state.reads = "missing";
    await draw();
    expect(presses()).toHaveLength(1);
    expect(state.place?.state).toBe("missing");
  });
});
