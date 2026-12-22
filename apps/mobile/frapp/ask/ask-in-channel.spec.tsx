import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange, AskPostStage } from "@repo/hooks";
import { ASK_COPY, ASK_POST_COPY } from "@repo/validation";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  exchanges: [] as AskExchange[],
  ask: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("./ask-access", () => ({
  useMayAsk: () => state.access,
  useKeptAskDraft: () => ({ keptDraft: () => "", keepDraft: vi.fn() }),
}));
vi.mock("@/lib/ask/use-ask-source-opener", () => ({
  useAskSourceOpener: () => ({
    open: async () => undefined,
    openingKey: null,
    failedOwner: null,
    clearNotice: () => undefined,
  }),
}));
vi.mock("./meet-sheet", () => ({
  useMeetGate: () => ({ ensureConsent: async () => true, consentSheet: null }),
}));
// The answer's own drawing has the Ask page's specs.
vi.mock("./ask-answer", async () => {
  const { createElement } =
    await vi.importActual<typeof import("react")>("react");
  return {
    AskTurn: ({ exchange }: { exchange: AskExchange }) =>
      createElement("Text", null, exchange.answer?.text ?? ""),
  };
});
// The shared core (`useChannelAskCore`) reads these modules directly.
vi.mock("@repo/hooks/use-ask", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ask")>()),
  useAsk: () => ({
    exchanges: [],
    channelExchanges: state.exchanges,
    conversationId: null,
    working: false,
    threadWorking: false,
    ask: state.ask,
    retry: vi.fn(),
    reset: vi.fn(),
    open: vi.fn(),
    removeConversation: vi.fn(),
    setProposal: vi.fn(),
    resolveProposal: vi.fn(),
    resolveCard: vi.fn(),
    dismissFromChannel: state.dismiss,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: [] } }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // FrappUi's reads.
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: null }),
}));

import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import {
  AskPlacement,
  AskTurnsUnder,
  ChannelAskBridge,
  ChannelAskStage,
  useChannelAsk,
  type ChannelAsk,
} from "./ask-in-channel";

function turn(overrides: Partial<AskExchange> = {}): AskExchange {
  return {
    id: "t1",
    question: "when is formal",
    phase: "done",
    step: null,
    preview: "",
    answer: {
      status: "answered",
      text: "Formal is Saturday, April 11.",
      citations: [{ index: 1 }],
      sources: [],
      unverified_citations: 0,
      report_receipt: "receipt-1",
      read_chat: false,
    } as never,
    proposal: null,
    resolution: null,
    failure: null,
    origin: { channelId: "c1", at: "2026-12-13T12:00:00Z", after: "m2" },
    ...overrides,
  };
}

const ROWS = [
  { key: "m1", at: "2026-12-13T11:00:00Z" },
  { key: "m2", at: "2026-12-13T11:50:00Z" },
];

let seen: ChannelAsk | null = null;
let tree: ReactTestRenderer | null = null;

function Channel({
  stage,
  onAsk,
}: {
  stage: AskPostStage | null;
  onAsk: (ask: ChannelAsk) => void;
}) {
  const ask = useChannelAsk("c1");
  onAsk(ask);
  return (
    <ChannelAskStage stage={stage}>
      <AskPlacement channelId="c1" rows={ROWS}>
        <AskTurnsUnder rowKey="m1" />
        <AskTurnsUnder rowKey="m2" />
      </AskPlacement>
    </ChannelAskStage>
  );
}

async function draw(stage: AskPostStage | null = null) {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ChannelAskBridge>
          <Channel
            stage={stage}
            onAsk={(ask) => {
              seen = ask;
            }}
          />
        </ChannelAskBridge>
      </FrappUi>,
    );
  });
  return tree!;
}

function pressLabel(label: string) {
  const node = tree!.root.find(
    (candidate) =>
      candidate.props.accessibilityLabel === label &&
      typeof candidate.props.onPress === "function",
  );
  return act(async () => node.props.onPress());
}

function stageStub(over: Partial<AskPostStage> = {}): AskPostStage {
  return {
    turnId: null,
    turn: null,
    flow: {
      stage: "idle",
      restricted: [],
      changed: false,
      failure: null,
      start: vi.fn(),
      confirm: vi.fn(),
      cancel: vi.fn(),
    },
    posted: 0,
    stage: vi.fn(),
    cancel: vi.fn(),
    ...over,
  };
}

/** `@Frapp` in a channel on the phone (3E9, #7370; R11Phones frame 5). */
describe("an answer asked from a channel, on the phone", () => {
  beforeEach(() => {
    state.access = "yes";
    state.exchanges = [turn()];
    state.ask.mockReset();
    state.dismiss.mockReset();
    seen = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
  });

  it("draws the turn under the message newest when it was asked, for its asker alone", async () => {
    await draw();
    const frame = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "ask-channel-turn-t1",
    );
    expect(frame).toHaveLength(1);
    const words = screenText(tree!);
    expect(words).toContain(ASK_COPY.only_you);
    expect(words).toContain("when is formal");
    expect(words).toContain("Formal is Saturday, April 11.");
  });

  it("asks from here, under the message the screen names", async () => {
    await draw();
    seen!.send!("when is formal", "m2");
    expect(state.ask).toHaveBeenCalledWith(
      "when is formal",
      expect.objectContaining({ channelId: "c1", afterMessage: "m2" }),
    );
  });

  it("draws nothing and asks nothing without Ask", async () => {
    state.access = "no";
    await draw();
    expect(seen!.send).toBeNull();
    expect(screenText(tree!)).not.toContain(ASK_COPY.only_you);
  });

  it("is taken out of the channel by Dismiss", async () => {
    await draw();
    await pressLabel(ASK_COPY.dismiss);
    expect(state.dismiss).toHaveBeenCalledWith("t1");
  });

  it("stages Post for everyone here, and says it is checking where it was", async () => {
    const stage = stageStub();
    await draw(stage);
    await pressLabel(ASK_POST_COPY.action);
    expect(stage.stage).toHaveBeenCalledWith("t1");

    act(() => tree!.unmount());
    await draw(
      stageStub({
        turnId: "t1",
        flow: { ...stageStub().flow, stage: "checking" },
      }),
    );
    expect(screenText(tree!)).toContain(ASK_POST_COPY.checking);
  });
});
