import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskConversationRow } from "@repo/hooks";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  rows: undefined as AskConversationRow[] | undefined,
  listFailed: false,
  refetchList: vi.fn(async () => undefined),
  conversationId: null as string | null,
  open: vi.fn<(chat: object) => void>(),
  reset: vi.fn<() => void>(),
  rename:
    vi.fn<
      (
        input: { id: string; title: string },
        handlers: { onSuccess: () => void; onError: () => void },
      ) => void
    >(),
  remove:
    vi.fn<
      (
        id: string,
        handlers: { onSuccess: () => void; onError: () => void },
      ) => void
    >(),
  fetchChat: vi.fn<(id: string) => Promise<object>>(),
  invalidated: [] as unknown[],
  toasts: [] as string[],
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("./ask-access", () => ({ useMayAsk: () => state.access }));
vi.mock("@repo/hooks", async () => {
  const keys = await vi.importActual<
    typeof import("@repo/hooks/use-ask-history")
  >("@repo/hooks/use-ask-history");
  const React = await vi.importActual<typeof import("react")>("react");
  return {
    askHistoryKeys: keys.askHistoryKeys,
    groupAskHistory: keys.groupAskHistory,
    askHistoryRowMeta: keys.askHistoryRowMeta,
    // The shared opener (tested in @repo/hooks), reading from the spec.
    useOpenAskConversation: (onOpened: (chat: object) => void) => {
      const [failure, setFailure] = React.useState<{
        id: string;
        gone: boolean;
      } | null>(null);
      const start = async (id: string) => {
        setFailure(null);
        try {
          const chat = await state.fetchChat(id);
          state.invalidated.push(id);
          onOpened(chat);
        } catch (error) {
          const gone =
            (error as { code?: string }).code ===
            "ai.ask.conversation.not_found";
          if (gone) state.invalidated.push(id);
          setFailure({ id, gone });
        }
      };
      return {
        start,
        cancel: () => undefined,
        opening: null,
        failure,
        clearFailure: () => setFailure(null),
      };
    },
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: { enabled_modules: {} } }),
    useActiveChapterId: () => "chapter-1",
    useFrappClient: () => ({}),
    useAsk: () => ({
      open: state.open,
      reset: state.reset,
      removeConversation: (id: string) => {
        if (state.conversationId === id) state.reset();
      },
      conversationId: state.conversationId,
    }),
    useAskConversations: () => ({
      data: state.rows,
      isError: state.listFailed,
      error: state.listFailed ? { statusCode: 503 } : null,
      isFetching: false,
      refetch: state.refetchList,
    }),
    useRenameAskConversation: () => ({
      mutate: state.rename,
      isPending: false,
    }),
    useDeleteAskConversation: () => ({
      mutate: state.remove,
      isPending: false,
    }),
  };
});

import { useRouter } from "expo-router";
import { formatTimeOfDay } from "@repo/formatting";
import {
  ASK_COPY,
  ASK_HISTORY_COPY,
  ASK_HISTORY_SEARCH_FROM,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { SHELL_PATHS } from "../shell/places";
import { AskHistoryScreen } from "./ask-history-screen";

const NOW = Date.now();
const today = new Date(NOW).toISOString();
const yesterday = new Date(NOW - 86_400_000).toISOString();

function row(fields: Partial<AskConversationRow>): AskConversationRow {
  return {
    id: "c1",
    title: "who still owes service hours",
    created_at: today,
    updated_at: today,
    last_opened_at: today,
    questions: 2,
    made: [],
    ...fields,
  } as AskConversationRow;
}

const ROWS = [
  row({ id: "c1" }),
  row({
    id: "c2",
    title: "make a cabinet meeting sunday at 8",
    last_opened_at: yesterday,
    questions: 6,
    made: ["event"],
  }),
  row({
    id: "c3",
    title: "give Riley 10 points for running the car wash",
    last_opened_at: yesterday,
    questions: 1,
    made: ["task", "points"],
  }),
];

const meta = (iso: string, questions: number) =>
  ASK_HISTORY_COPY.rowMeta(formatTimeOfDay(iso), questions);

/**
 * Ask's History on the phone (#7369; R11Phones frames 3 and 4, R15Ask): the
 * kept chats by day, opening one on Ask, and Rename and Delete from a press
 * and hold. Made-up chats throughout.
 */
describe("Ask's History on the phone (#7369)", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();

  beforeEach(() => {
    vi.clearAllMocks();
    state.access = "yes";
    state.rows = ROWS;
    state.listFailed = false;
    state.conversationId = null;
    state.invalidated = [];
    state.toasts = [];
    vi.mocked(router.canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskHistoryScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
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

  it("groups the chats by day, each with its time, its questions and what it made", async () => {
    await draw();
    const said = words();
    expect(said).toContain(ASK_HISTORY_COPY.title);
    expect(said.indexOf("Today")).toBeLessThan(said.indexOf("Yesterday"));
    expect(said).toContain(meta(today, 2));
    expect(said).toContain(meta(yesterday, 6));
    expect(said).toContain(meta(yesterday, 1));
    expect(said).toContain(ASK_HISTORY_COPY.kept);
    // What a chat made is named for a screen reader, in the shared order.
    expect(
      labelled(
        `make a cabinet meeting sunday at 8, ${meta(yesterday, 6)}, ${ASK_HISTORY_COPY.made.event}`,
      ),
    ).not.toHaveLength(0);
    expect(
      labelled(
        `give Riley 10 points for running the car wash, ${meta(yesterday, 1)}, ${ASK_HISTORY_COPY.made.task}, ${ASK_HISTORY_COPY.made.points}`,
      ),
    ).not.toHaveLength(0);
    const symbols = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(symbols).toEqual(
      expect.arrayContaining(["event", "task", "gavePoints"]),
    );
  });

  it("says there are none yet, and how long they are kept (R15Ask)", async () => {
    state.rows = [];
    await draw();
    expect(words()).toContain(ASK_HISTORY_COPY.empty);
    expect(words()).toContain(ASK_HISTORY_COPY.kept);
  });

  it("holds the list's place while it loads, and says when it couldn't", async () => {
    state.rows = undefined;
    await draw();
    expect(labelled(ASK_HISTORY_COPY.title)).not.toHaveLength(0);
    act(() => tree?.unmount());
    state.listFailed = true;
    await draw();
    expect(words()).toContain(ASK_HISTORY_COPY.loadFailed);
    await press(ASK_HISTORY_COPY.tryAgain);
    expect(state.refetchList).toHaveBeenCalled();
  });

  it("offers a search only past fifteen chats, and says when none match", async () => {
    await draw();
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(0);
    act(() => tree?.unmount());
    state.rows = Array.from({ length: ASK_HISTORY_SEARCH_FROM + 1 }, (_, i) =>
      row({ id: `c${i}`, title: i === 3 ? "formal dates" : `chat ${i}` }),
    );
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.accessibilityLabel).toBe(ASK_HISTORY_COPY.search);
    await act(async () => field.props.onChangeText("formal"));
    expect(words()).toContain("formal dates");
    expect(words()).not.toContain("chat 4");
    await act(async () => field.props.onChangeText("zzz"));
    expect(words()).toContain(ASK_HISTORY_COPY.noMatch);
  });

  it("opens a chat on Ask, read afresh", async () => {
    const chat = { id: "c2", title: "make a cabinet meeting", turns: [] };
    state.fetchChat.mockResolvedValue(chat);
    await draw();
    const [target] = named("make a cabinet meeting sunday at 8");
    await act(async () => target!.props.onPress());
    expect(state.fetchChat).toHaveBeenCalledWith("c2");
    expect(state.open).toHaveBeenCalledWith(chat);
    expect(router.back).toHaveBeenCalled();
    // Reading it restarts its 90 days: the list is read again.
    expect(state.invalidated).not.toHaveLength(0);
  });

  it("says a chat that is gone is gone, and reads the list again", async () => {
    state.fetchChat.mockRejectedValue({
      statusCode: 404,
      code: "ai.ask.conversation.not_found",
    });
    await draw();
    const [target] = named("who still owes service hours");
    await act(async () => target!.props.onPress());
    expect(state.toasts).toEqual([ASK_HISTORY_COPY.gone]);
    // The list is read again, without it.
    expect(state.invalidated).toEqual(["c1"]);
    expect(state.open).not.toHaveBeenCalled();
  });

  it("says a chat couldn't open, and tries again", async () => {
    state.fetchChat.mockRejectedValueOnce({ statusCode: 503 });
    await draw();
    const [target] = named("who still owes service hours");
    await act(async () => target!.props.onPress());
    expect(words()).toContain(ASK_HISTORY_COPY.openFailed);
    state.fetchChat.mockResolvedValueOnce({ id: "c1", turns: [] });
    await press(ASK_HISTORY_COPY.tryAgain);
    expect(state.fetchChat).toHaveBeenCalledTimes(2);
    expect(state.open).toHaveBeenCalled();
  });

  it("starts a new thread from its compose button and goes back to Ask", async () => {
    await draw();
    await press(ASK_COPY.new_thread);
    expect(state.reset).toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });

  it("opens Rename then Delete conversation from a press and hold, headed by the chat (R11Phones)", async () => {
    await draw();
    await hold("make a cabinet meeting sunday at 8");
    const items = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel);
    expect(items).toEqual([ASK_HISTORY_COPY.rename, ASK_HISTORY_COPY.delete]);
    // The chat heads the sheet: its name twice, the row and the head.
    expect(
      words().split("make a cabinet meeting sunday at 8").length - 1,
    ).toBeGreaterThanOrEqual(2);
  });

  it('opens the same sheet from the row\'s visible "..." (#7900)', async () => {
    await draw();
    await press("More for make a cabinet meeting sunday at 8");
    const items = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel);
    expect(items).toEqual([ASK_HISTORY_COPY.rename, ASK_HISTORY_COPY.delete]);
  });

  it("renames a chat, and says when it couldn't", async () => {
    state.rename.mockImplementation((_input, handlers) => handlers.onError());
    await draw();
    await hold("who still owes service hours");
    await press(ASK_HISTORY_COPY.rename);
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.value).toBe("who still owes service hours");
    expect(field.props.maxLength).toBe(80);
    await act(async () => field.props.onChangeText("Service hours owed"));
    await press(ASK_HISTORY_COPY.save);
    expect(state.rename).toHaveBeenCalledWith(
      { id: "c1", title: "Service hours owed" },
      expect.anything(),
    );
    expect(words()).toContain(ASK_HISTORY_COPY.renameFailed);
  });

  it("asks before deleting, and starts Ask over when the open chat goes", async () => {
    state.conversationId = "c1";
    state.remove.mockImplementation((_id, handlers) => handlers.onSuccess());
    await draw();
    await hold("who still owes service hours");
    await press(ASK_HISTORY_COPY.delete);
    expect(words()).toContain(ASK_HISTORY_COPY.deleteTitle);
    expect(words()).toContain(
      ASK_HISTORY_COPY.deleteBody("who still owes service hours"),
    );
    await press(ASK_HISTORY_COPY.confirmDelete);
    expect(state.remove).toHaveBeenCalledWith("c1", expect.anything());
    expect(state.reset).toHaveBeenCalled();
    expect(words()).not.toContain(ASK_HISTORY_COPY.deleteTitle);
  });

  it("leaves Ask as it is when another chat is deleted, and says when it couldn't", async () => {
    state.conversationId = "c9";
    state.remove.mockImplementation((_id, handlers) => handlers.onError());
    await draw();
    await hold("who still owes service hours");
    await press(ASK_HISTORY_COPY.delete);
    await press(ASK_HISTORY_COPY.confirmDelete);
    expect(state.reset).not.toHaveBeenCalled();
    expect(state.toasts).toEqual([ASK_HISTORY_COPY.deleteFailed]);
  });

  it("sends a member without Frapp Intelligence to Ask", async () => {
    state.access = "no";
    await draw();
    expect(router.replace).toHaveBeenCalledWith(SHELL_PATHS.ask);
  });
});
