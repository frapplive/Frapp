import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AskConversationProvider,
  FrappClientProvider,
  useAsk,
  type AskConversation,
} from "@repo/hooks";
import { FrappUi } from "@/frapp/ui/provider";

const state = vi.hoisted(() => ({
  push: vi.fn(),
  get: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
}));
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () => "yes",
  useKeptAskDraft: () => ({ keptDraft: () => "", keepDraft: vi.fn() }),
}));
vi.mock("@/frapp/ask/meet-sheet", () => ({
  useMeetGate: () => ({ ensureConsent: async () => true, consentSheet: null }),
}));
vi.mock("@/lib/ask/use-ask-source-opener", () => ({
  useAskSourceOpener: () => ({
    open: async () => undefined,
    openingKey: null,
    failedOwner: null,
    clearNotice: () => undefined,
  }),
}));
vi.mock("@/frapp/ui/toast", () => ({
  toast: state.toast,
  errorToast: state.toast,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: ["ai:use"] } }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: null }),
}));

import { ChannelAskBridge } from "@/frapp/ask/ask-in-channel";
import { AskChatRows } from "@/frapp/chat/ask-chat-rows";

describe("ChannelAskBridge with real AskConversationProvider (#8548)", () => {
  let tree: ReactTestRenderer | undefined;
  let seen: AskConversation | null = null;

  function Probe() {
    seen = useAsk();
    return null;
  }

  beforeEach(() => {
    seen = null;
    state.push.mockReset();
    state.get.mockReset();
    state.toast.mockReset();
    state.get.mockImplementation(async (path: string) => {
      if (path === "/v1/ai/ask/conversations") {
        return {
          data: {
            conversations: [
              {
                id: "t1",
                title: "Dues deadline",
                created_at: "2026-12-20T00:00:00.000Z",
                updated_at: "2026-12-20T00:00:00.000Z",
                last_opened_at: "2026-12-20T00:00:00.000Z",
                questions: 1,
                made: [],
              },
            ],
          },
          error: undefined,
          response: { ok: true, status: 200 },
        };
      }
      if (path === "/v1/ai/ask/conversations/{id}") {
        return {
          data: {
            id: "t1",
            title: "Dues deadline",
            created_at: "2026-12-20T00:00:00.000Z",
            updated_at: "2026-12-20T00:00:00.000Z",
            last_opened_at: "2026-12-20T00:00:00.000Z",
            turns: [
              {
                position: 1,
                question: "When are dues due?",
                answer: {
                  status: "answered",
                  reason: null,
                  text: "Friday at 5 PM.",
                  citations: [],
                  sources: [],
                  left_out_messages: 0,
                  unverified_citations: 0,
                  truncated: false,
                  saved: false,
                },
                card: null,
                removed: false,
                created_at: "2026-12-20T00:00:00.000Z",
              },
            ],
          },
          error: undefined,
          response: { ok: true, status: 200 },
        };
      }
      return { data: undefined, error: { statusCode: 404 }, response: { ok: false, status: 404 } };
    });
  });

  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("presses the Frapp Intelligence row and then a thread without throwing", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await act(async () => {
      tree = create(
        <QueryClientProvider client={queryClient}>
          <FrappClientProvider
            client={{ GET: state.get, POST: vi.fn() } as never}
            chapterId="ch-1"
          >
            <FrappUi>
              <AskConversationProvider scope="u1:ch-1">
                <ChannelAskBridge>
                  <Probe />
                  <AskChatRows />
                </ChannelAskBridge>
              </AskConversationProvider>
            </FrappUi>
          </FrappClientProvider>
        </QueryClientProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const mainButton = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === "Frapp Intelligence",
    );
    await act(async () => {
      mainButton.props.onPress();
    });
    expect(seen?.conversationId).toBeNull();
    expect(state.push).toHaveBeenCalledWith("/ask");

    const threadButton = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "ask-thread-row",
    );
    await act(async () => {
      threadButton.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(seen?.conversationId).toBe("t1");
    expect(seen?.exchanges).toHaveLength(1);
    expect(seen?.exchanges[0]?.question).toBe("When are dues due?");
    expect(state.push).toHaveBeenCalledTimes(2);
    expect(state.toast).not.toHaveBeenCalled();

    // Pressing the already-open thread shows it without re-fetching.
    const callsBefore = state.get.mock.calls.length;
    await act(async () => {
      threadButton.props.onPress();
    });
    expect(state.get.mock.calls.length).toBe(callsBefore);
    expect(state.push).toHaveBeenCalledTimes(3);
  });
});
