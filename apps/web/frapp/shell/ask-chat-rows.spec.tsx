import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WEB_PRESS_NAME_ATTRIBUTE } from "@repo/observability";
import { HomePlacesProvider } from "@repo/hooks/home-places";
import { ASK_HISTORY_COPY } from "@repo/validation";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  panel: false,
  pathname: "/chat",
  working: false,
  conversationId: null as string | null,
  rows: [] as { id: string; title: string }[],
  isError: false,
  setPanel: vi.fn(),
  showChat: vi.fn(),
  handDraft: vi.fn(),
  startNewThread: vi.fn(),
  open: vi.fn(),
  openerStart: vi.fn(),
  openerFailure: null as { id: string; gone: boolean } | null,
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../ui/toast", () => ({ errorToast: state.toast }));
vi.mock("../ask/ask-host", () => ({
  useAskHost: () => ({
    access: state.access,
    panel: state.panel,
    setPanel: state.setPanel,
    showChat: state.showChat,
    handDraft: state.handDraft,
    keptDraft: () => "",
    keepDraft: vi.fn(),
    handed: null,
    chatTick: 0,
    startNewThread: () => {
      if (!state.working) state.startNewThread();
    },
  }),
}));
vi.mock("@repo/hooks", () => ({
  useAsk: () => ({
    conversationId: state.conversationId,
    open: state.open,
  }),
  useAskConversations: () => ({
    data: state.isError ? undefined : state.rows,
    isError: state.isError,
    isPending: false,
  }),
  useOpenAskConversation: () => ({
    start: state.openerStart,
    opening: null,
    failure: state.openerFailure,
    cancel: vi.fn(),
  }),
}));

import { AskChatRows } from "./ask-chat-rows";

describe("AskChatRows atop web chat list (#8548)", () => {
  beforeEach(() => {
    state.access = "yes";
    state.panel = false;
    state.pathname = "/chat";
    state.working = false;
    state.conversationId = null;
    state.rows = [];
    state.isError = false;
    state.openerFailure = null;
    for (const mock of [
      state.setPanel,
      state.showChat,
      state.handDraft,
      state.startNewThread,
      state.open,
      state.openerStart,
      state.toast,
    ]) {
      mock.mockReset();
    }
  });

  it("renders nothing for a member without Frapp Intelligence", () => {
    state.access = "no";
    state.rows = [{ id: "t1", title: "Private question" }];
    const { container } = render(<AskChatRows />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the row and up to three threads, and records fixed track names without the thread title", async () => {
    state.rows = [
      { id: "t1", title: "My secret dues question" },
      { id: "t2", title: "Formal date" },
      { id: "t3", title: "Quorum rules" },
      { id: "t4", title: "Fourth thread hidden" },
    ];
    render(<AskChatRows />);
    const mainRow = screen.getByRole("button", { name: "Frapp Intelligence" });
    expect(mainRow).toHaveAttribute(
      WEB_PRESS_NAME_ATTRIBUTE,
      "frapp intelligence: new thread",
    );
    const t1 = screen.getByRole("button", { name: "My secret dues question" });
    expect(t1).toHaveAttribute(
      WEB_PRESS_NAME_ATTRIBUTE,
      "frapp intelligence: open thread",
    );
    expect(t1.getAttribute(WEB_PRESS_NAME_ATTRIBUTE)).not.toContain("secret");
    expect(screen.getByRole("button", { name: "Formal date" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quorum rules" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Fourth thread hidden" }),
    ).toBeNull();

    await userEvent.click(mainRow);
    expect(state.startNewThread).toHaveBeenCalledTimes(1);
    expect(state.setPanel).toHaveBeenCalledWith(true);

    await userEvent.click(t1);
    expect(state.openerStart).toHaveBeenCalledWith("t1");
  });

  it("holds the room it took last time until it is known who has it", () => {
    state.access = "unknown";
    const { container } = render(
      <HomePlacesProvider
        value={{
          held: { ask: 112 },
          settled: vi.fn(),
          waiting: false,
          landed: vi.fn(),
        }}
      >
        <AskChatRows />
      </HomePlacesProvider>,
    );
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe(
      "112px",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("leaves the row alone with no error message when the thread read fails", () => {
    state.isError = true;
    render(<AskChatRows />);
    expect(
      screen.getByRole("button", { name: "Frapp Intelligence" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("keeps a question still being answered when pressed while working", async () => {
    state.working = true;
    render(<AskChatRows />);
    await userEvent.click(
      screen.getByRole("button", { name: "Frapp Intelligence" }),
    );
    expect(state.startNewThread).not.toHaveBeenCalled();
    expect(state.setPanel).toHaveBeenCalledWith(true);
  });

  it("toasts ASK_HISTORY_COPY.gone when an opened thread was deleted elsewhere", () => {
    state.openerFailure = { id: "t1", gone: true };
    render(<AskChatRows />);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: ASK_HISTORY_COPY.gone,
        retry: undefined,
      }),
    );
  });

  it("offers Try again when a thread couldn't open", () => {
    state.openerFailure = { id: "t1", gone: false };
    render(<AskChatRows />);
    const said = state.toast.mock.calls[0]![0] as {
      line: string;
      retry: () => void;
    };
    expect(said.line).toBe(ASK_HISTORY_COPY.openFailed);
    said.retry();
    expect(state.openerStart).toHaveBeenCalledWith("t1");
  });
});
