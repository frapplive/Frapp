import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskThreadRow } from "@repo/hooks";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  rows: [] as AskThreadRow[],
  listPending: false,
  listFailed: false,
  refetchList: vi.fn(),
  startThread: vi.fn<() => string>(),
  openThread: vi.fn<(row: { key: string }) => string>(),
  rename: vi.fn<(input: { id: string; title: string }) => Promise<unknown>>(),
  remove:
    vi.fn<
      (
        id: string,
        handlers: { onSuccess: () => void; onError: (error: unknown) => void },
      ) => void
    >(),
  down: { statusCode: 503 },
  removing: false,
  renaming: false,
  toasts: [] as string[],
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("./ask-access", () => ({ useMayAsk: () => state.access }));
vi.mock("@repo/hooks", async () => ({
  askHistoryRowMeta: (
    await vi.importActual<typeof import("@repo/hooks/use-ask-history")>(
      "@repo/hooks/use-ask-history",
    )
  ).askHistoryRowMeta,
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: { enabled_modules: {} } }),
  useAskThreads: () => ({
    startThread: state.startThread,
    openThread: state.openThread,
  }),
}));
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreadRows: () => ({
    rows: state.rows,
    isPending: state.listPending,
    isError: state.listFailed,
    error: state.listFailed ? state.down : null,
    isFetching: false,
    refetch: state.refetchList,
    reads: state.listFailed ? "missing" : "in",
  }),
}));
vi.mock("@repo/hooks/use-ask-history", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ask-history")>()),
  useRenameAskConversation: () => ({
    mutateAsync: state.rename,
    isPending: state.renaming,
  }),
  useDeleteAskConversation: () => ({
    mutate: state.remove,
    isPending: state.removing,
  }),
}));

import { useRouter } from "expo-router";
import { formatTimeOfDay } from "@repo/formatting";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ASK_COPY,
  ASK_THREADS_COPY,
  ASK_THREADS_SEARCH_FROM,
  CONTROL_WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { pressNames } from "@/test/press-names";
import { TABS, askThreadPath } from "../shell/places";
import { AskThreadsScreen } from "./ask-threads-screen";

const NOW = Date.now();
const today = new Date(NOW).toISOString();
const yesterday = new Date(NOW - 86_400_000).toISOString();

function row(fields: Partial<AskThreadRow>): AskThreadRow {
  return {
    key: "t1",
    conversationId: "c1",
    title: "who still owes service hours",
    updatedAt: today,
    questions: 2,
    made: [],
    ...fields,
  };
}

const ROWS = [
  row({}),
  row({
    key: "t2",
    conversationId: "c2",
    title: "make a cabinet meeting sunday at 8",
    updatedAt: yesterday,
    questions: 6,
    made: ["event"],
  }),
  row({
    key: "t3",
    conversationId: "c3",
    title: "give Riley 10 points for running the car wash",
    updatedAt: yesterday,
    questions: 1,
    made: ["task", "points"],
  }),
];

const meta = (iso: string, questions: number) =>
  ASK_THREADS_COPY.rowMeta(formatTimeOfDay(iso), questions);

/**
 * All threads on the phone (#7369, #8548; R11Phones frames 3 and 4, R15Ask):
 * the member's threads by day, opening one on its own screen, and Rename and
 * Delete from a press and hold. Made-up threads throughout.
 */
describe("All threads on the phone (#7369, #8548)", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();

  beforeEach(() => {
    vi.clearAllMocks();
    state.access = "yes";
    state.rows = ROWS;
    state.listPending = false;
    state.listFailed = false;
    state.removing = false;
    state.renaming = false;
    state.startThread.mockReturnValue("t-new");
    state.openThread.mockImplementation((opened) => opened.key);
    state.toasts = [];
    vi.mocked(router.canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (showing: string | null = null) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskThreadsScreen showing={showing} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const redraw = async () =>
    act(async () =>
      tree!.update(
        <FrappUi>
          <AskThreadsScreen showing={null} />
        </FrappUi>,
      ),
    );
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  const named = (start: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        String(node.props.accessibilityLabel ?? "").startsWith(start) &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label).filter(
      (node) => typeof node.props.onPress === "function",
    );
    if (!target) throw new Error(`Nothing to press labelled "${label}"`);
    await act(async () => {
      target.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } });
    });
  };
  const hold = async (start: string) => {
    const [target] = named(start);
    if (!target) throw new Error(`No row named "${start}"`);
    await act(async () => {
      target.props.onLongPress({ nativeEvent: { pageX: 0, pageY: 0 } });
    });
  };
  const words = () => screenText(tree!);

  it("groups the threads by day, each with its time, its questions and what it made", async () => {
    await draw();
    const said = words();
    expect(said).toContain(ASK_THREADS_COPY.title);
    expect(said.indexOf("Today")).toBeLessThan(said.indexOf("Yesterday"));
    expect(said).toContain(meta(today, 2));
    expect(said).toContain(meta(yesterday, 6));
    expect(said).toContain(meta(yesterday, 1));
    expect(said).toContain(ASK_THREADS_COPY.kept);
    // What a thread made is named for a screen reader, in the shared order.
    expect(
      labelled(
        `make a cabinet meeting sunday at 8, ${meta(yesterday, 6)}, ${ASK_THREADS_COPY.made.event}`,
      ),
    ).not.toHaveLength(0);
    expect(
      labelled(
        `give Riley 10 points for running the car wash, ${meta(yesterday, 1)}, ${ASK_THREADS_COPY.made.task}, ${ASK_THREADS_COPY.made.points}`,
      ),
    ).not.toHaveLength(0);
    const symbols = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(symbols).toEqual(
      expect.arrayContaining(["event", "task", "gavePoints"]),
    );
  });

  it("shows its empty place when there are none yet (#9088)", async () => {
    state.rows = [];
    await draw();
    expect(words()).toContain(EMPTY_PLACES.askThreads.line);
  });

  it("holds the list's place while it loads, and says when it couldn't", async () => {
    state.rows = [];
    state.listPending = true;
    await draw();
    expect(labelled(ASK_THREADS_COPY.title)).not.toHaveLength(0);
    act(() => tree?.unmount());
    state.listPending = false;
    state.listFailed = true;
    await draw();
    expect(words()).toContain(ASK_THREADS_COPY.loadFailed);
    await press(ASK_THREADS_COPY.tryAgain);
    expect(state.refetchList).toHaveBeenCalled();
  });

  it("offers a search only past fifteen threads, and says when none match", async () => {
    await draw();
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(0);
    act(() => tree?.unmount());
    state.rows = Array.from({ length: ASK_THREADS_SEARCH_FROM + 1 }, (_, i) =>
      row({
        key: `t${i}`,
        conversationId: `c${i}`,
        title: i === 3 ? "formal dates" : `chat ${i}`,
      }),
    );
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.accessibilityLabel).toBe(ASK_THREADS_COPY.search);
    await act(async () => field.props.onChangeText("formal"));
    expect(words()).toContain("formal dates");
    expect(words()).not.toContain("chat 4");
    await act(async () => field.props.onChangeText("zzz"));
    expect(words()).toContain('Nothing for "zzz"');
  });

  it("opens the thread pressed on its own screen, over the one under the list", async () => {
    await draw("t1");
    const [target] = named("make a cabinet meeting sunday at 8");
    await act(async () => target!.props.onPress());
    expect(state.openThread).toHaveBeenCalledWith(
      expect.objectContaining({ key: "t2", conversationId: "c2" }),
    );
    expect(router.dismissTo).toHaveBeenCalledWith(askThreadPath("t2"));
  });

  it("goes back to the thread it was opened over as it was, without reading it again", async () => {
    await draw("t1");
    const [target] = named("who still owes service hours");
    await act(async () => target!.props.onPress());
    expect(state.openThread).not.toHaveBeenCalled();
    expect(router.dismissTo).toHaveBeenCalledWith(askThreadPath("t1"));
  });

  it("starts a new thread from its compose button", async () => {
    await draw();
    await press(ASK_COPY.new_thread);
    expect(state.startThread).toHaveBeenCalledWith();
    expect(router.dismissTo).toHaveBeenCalledWith(askThreadPath("t-new"));
  });

  it("offers no Rename or Delete on a thread the server hasn't kept", async () => {
    state.rows = [row({ conversationId: null })];
    await draw();
    expect(labelled("More for who still owes service hours")).toHaveLength(0);
    expect(named("who still owes service hours")).not.toHaveLength(0);
  });

  it("names its presses in fixed words, never a thread's own", async () => {
    await draw();
    const names = pressNames(tree!.root);
    expect(names).toEqual(expect.arrayContaining(["All threads row"]));
    for (const { title } of ROWS) {
      expect(names.some((name) => name.includes(title))).toBe(false);
    }
  });

  it("opens Rename then Delete from a press and hold (R11Phones)", async () => {
    await draw();
    await hold("make a cabinet meeting sunday at 8");
    const items = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel);
    expect(items).toEqual([ASK_THREADS_COPY.rename, ASK_THREADS_COPY.delete]);
  });

  it('opens the same menu from the row\'s visible "..." (#7900)', async () => {
    await draw();
    await press("More for make a cabinet meeting sunday at 8");
    const items = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel);
    expect(items).toEqual([ASK_THREADS_COPY.rename, ASK_THREADS_COPY.delete]);
  });

  const openRename = async () => {
    await draw();
    await hold("who still owes service hours");
    await press(ASK_THREADS_COPY.rename);
    return () =>
      tree!.root.find((node) => (node.type as unknown) === "TextInput");
  };

  it("renames a thread, and closes once it is saved", async () => {
    state.rename.mockResolvedValue(undefined);
    const field = await openRename();
    expect(field().props.value).toBe("who still owes service hours");
    expect(field().props.maxLength).toBe(80);
    await act(async () => field().props.onChangeText("Service hours owed"));
    await press(ASK_THREADS_COPY.save);
    expect(state.rename).toHaveBeenCalledWith({
      id: "c1",
      title: "Service hours owed",
    });
    expect(words()).not.toContain(ASK_THREADS_COPY.renameLabel);
    expect(state.toasts).toEqual([]);
  });

  it("says why it couldn't rename, and keeps what was typed (#9348)", async () => {
    state.rename.mockRejectedValue(new TypeError("Failed to fetch"));
    const field = await openRename();
    await act(async () => field().props.onChangeText("Service hours owed"));
    await press(ASK_THREADS_COPY.save);
    expect(state.toasts).toEqual([
      failureLine(
        new TypeError("Failed to fetch"),
        ASK_THREADS_COPY.renameFailed,
      ),
    ]);
    expect(state.toasts[0]).not.toBe(ASK_THREADS_COPY.renameFailed);
    expect(field().props.value).toBe("Service hours owed");
  });

  it("greys Save while there is no name to save (#9348)", async () => {
    const field = await openRename();
    await act(async () => field().props.onChangeText("   "));
    const [save] = labelled(ASK_THREADS_COPY.save);
    expect(save!.props.accessibilityState).toMatchObject({ disabled: true });
    await press(ASK_THREADS_COPY.save);
    expect(state.rename).not.toHaveBeenCalled();
  });

  it("can't be left, or saved twice, while a name is saving (#9348)", async () => {
    const field = await openRename();
    await act(async () => field().props.onChangeText("Rush budget"));
    state.renaming = true;
    await redraw();
    await press(ASK_THREADS_COPY.cancel);
    await press(CONTROL_WORDS.close);
    await press(ASK_THREADS_COPY.save);
    await act(async () => field().props.onSubmitEditing());
    expect(field().props.value).toBe("Rush budget");
    expect(state.rename).not.toHaveBeenCalled();
  });

  it("asks before deleting", async () => {
    state.remove.mockImplementation((_id, handlers) => handlers.onSuccess());
    await draw();
    await hold("who still owes service hours");
    await press(ASK_THREADS_COPY.delete);
    expect(words()).toContain(ASK_THREADS_COPY.deleteTitle);
    expect(words()).toContain(ASK_THREADS_COPY.deleteBody);
    await press(ASK_THREADS_COPY.confirmDelete);
    expect(state.remove).toHaveBeenCalledWith("c1", expect.anything());
    expect(words()).not.toContain(ASK_THREADS_COPY.deleteTitle);
  });

  it("says when a thread couldn't be deleted", async () => {
    state.remove.mockImplementation((_id, handlers) =>
      handlers.onError({ statusCode: 503 }),
    );
    await draw();
    await hold("who still owes service hours");
    await press(ASK_THREADS_COPY.delete);
    await press(ASK_THREADS_COPY.confirmDelete);
    expect(state.toasts).toEqual([ASK_THREADS_COPY.deleteFailed]);
    // Still asked, so Delete is right there to press again.
    expect(words()).toContain(ASK_THREADS_COPY.deleteTitle);
  });

  it("can't be called off once the thread is being deleted (#9348)", async () => {
    await draw();
    await hold("who still owes service hours");
    await press(ASK_THREADS_COPY.delete);
    state.removing = true;
    await press(ASK_THREADS_COPY.confirmDelete);
    await redraw();
    await press(ASK_THREADS_COPY.cancel);
    await press(CONTROL_WORDS.close);
    expect(words()).toContain(ASK_THREADS_COPY.deleteTitle);
  });

  it("says the list couldn't load over the threads this phone holds (#9348)", async () => {
    state.rows = [row({ conversationId: null })];
    state.listFailed = true;
    await draw();
    expect(words()).toContain(ASK_THREADS_COPY.loadFailed);
    expect(words()).toContain("who still owes service hours");
  });

  it("sends a member without Frapp Intelligence to Chat", async () => {
    state.access = "no";
    await draw();
    expect(router.dismissTo).toHaveBeenCalledWith(TABS.chat.path);
  });
});
