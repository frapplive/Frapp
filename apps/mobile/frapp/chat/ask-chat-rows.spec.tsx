import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_PRESS_NAME_PROP } from "@repo/observability";
import { ASK_HISTORY_COPY } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  conversationId: null as string | null,
  working: false,
  rows: [] as { id: string; title: string }[],
  isError: false,
  push: vi.fn(),
  reset: vi.fn(),
  open: vi.fn(),
  openerStart: vi.fn(),
  openerClear: vi.fn(),
  openerFailure: null as { id: string; gone: boolean } | null,
  toast: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
}));
vi.mock("@/frapp/ask/ask-open-context", () => ({
  useAskBridgeAccess: () => state.access,
  useAskThreadState: () => ({
    conversationId: state.conversationId,
    threadWorking: state.working,
  }),
  useStartNewAskThread: () => () => {
    if (!state.working) state.reset();
  },
  useOpenAskThread: () => state.open,
  useKeepAskDraftFromBridge: () => vi.fn(),
}));
vi.mock("@/frapp/ui/toast", () => ({ errorToast: state.toast }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useAskConversations: () => ({
    data: state.isError ? undefined : state.rows,
    isError: state.isError,
    isPending: false,
  }),
  useOpenAskConversation: () => ({
    start: state.openerStart,
    opening: null,
    failure: state.openerFailure,
    clearFailure: state.openerClear,
    cancel: vi.fn(),
  }),
}));

import { AskChatRows } from "@/frapp/chat/ask-chat-rows";

describe("AskChatRows atop phone chat list (#8548)", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    state.access = "yes";
    state.conversationId = null;
    state.working = false;
    state.rows = [];
    state.isError = false;
    state.openerFailure = null;
    for (const mock of [
      state.push,
      state.reset,
      state.open,
      state.openerStart,
      state.openerClear,
      state.toast,
    ]) {
      mock.mockReset();
    }
  });

  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskChatRows />
        </FrappUi>,
      );
    });
    return tree!;
  };

  it("renders nothing for a member without Frapp Intelligence", async () => {
    state.access = "no";
    state.rows = [{ id: "t1", title: "Private question" }];
    const rendered = await draw();
    expect(rendered.root.findAllByProps({ testID: "ask-chat-rows" })).toHaveLength(0);
  });

  it("shows the row and up to two threads, and records fixed track names without the thread title", async () => {
    state.rows = [
      { id: "t1", title: "My secret dues question" },
      { id: "t2", title: "Formal date" },
      { id: "t3", title: "Third thread hidden" },
    ];
    const rendered = await draw();
    const mainButton = rendered.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === "Frapp Intelligence",
    );
    expect(mainButton.props[PHONE_PRESS_NAME_PROP]).toBe(
      "frapp intelligence: new thread",
    );

    const threadButtons = rendered.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "ask-thread-row",
    );
    expect(threadButtons).toHaveLength(2);
    expect(threadButtons[0].props.accessibilityLabel).toBe(
      "My secret dues question",
    );
    expect(threadButtons[0].props[PHONE_PRESS_NAME_PROP]).toBe(
      "frapp intelligence: open thread",
    );
    expect(threadButtons[0].props[PHONE_PRESS_NAME_PROP]).not.toContain(
      "secret",
    );
    expect(threadButtons[1].props.accessibilityLabel).toBe("Formal date");

    await act(async () => {
      mainButton.props.onPress();
    });
    expect(state.reset).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/ask");

    await act(async () => {
      threadButtons[0].props.onPress();
    });
    expect(state.openerStart).toHaveBeenCalledWith("t1");
  });

  it("leaves the row alone with no error message when the thread read fails", async () => {
    state.isError = true;
    const rendered = await draw();
    expect(
      rendered.root.findAllByProps({ testID: "ask-chat-rows" }),
    ).toHaveLength(1);
    expect(
      rendered.root.findAllByProps({ testID: "ask-thread-row" }),
    ).toHaveLength(0);
  });

  it("keeps a question still being answered when pressed while working", async () => {
    state.working = true;
    const rendered = await draw();
    const mainButton = rendered.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === "Frapp Intelligence",
    );
    await act(async () => {
      mainButton.props.onPress();
    });
    expect(state.reset).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/ask");
  });

  it("toasts ASK_HISTORY_COPY.gone when an opened thread was deleted elsewhere", async () => {
    state.openerFailure = { id: "t1", gone: true };
    await draw();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: ASK_HISTORY_COPY.gone,
        retry: undefined,
      }),
    );
  });

  it("offers Try again when a thread couldn't open", async () => {
    state.openerFailure = { id: "t1", gone: false };
    await draw();
    const said = state.toast.mock.calls[0]![0] as {
      line: string;
      retry: () => void;
    };
    expect(said.line).toBe(ASK_HISTORY_COPY.openFailed);
    said.retry();
    expect(state.openerStart).toHaveBeenCalledWith("t1");
  });

  it("shows the already open thread without re-reading it from the server", async () => {
    state.conversationId = "t1";
    state.rows = [{ id: "t1", title: "Already open" }];
    const rendered = await draw();
    const threadButton = rendered.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "ask-thread-row",
    );
    await act(async () => {
      threadButton.props.onPress();
    });
    expect(state.openerStart).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/ask");
  });

  it("shows the waiting thread instead of opening another while the open thread is answering", async () => {
    state.working = true;
    state.rows = [{ id: "t2", title: "Another thread" }];
    const rendered = await draw();
    const threadButton = rendered.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "ask-thread-row",
    );
    await act(async () => {
      threadButton.props.onPress();
    });
    expect(state.openerStart).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/ask");
  });
});
