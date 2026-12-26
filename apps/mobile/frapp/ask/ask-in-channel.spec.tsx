import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange, AskPostStage } from "@repo/hooks";
import { ASK_COPY, ASK_POST_COPY } from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  exchanges: [] as AskExchange[],
  busy: new Set<string>(),
  ask: vi.fn(),
  retry: vi.fn(),
  forChannel: vi.fn(() => "thread-1"),
  dismiss: vi.fn(),
}));
// One object, as the provider holds one: a new one each draw would read as
// a new store.
const held = vi.hoisted(() => ({
  store: {
    subscribe: () => () => undefined,
    channelTurns: () => state.exchanges,
    busyChannels: () => state.busy,
    forChannel: state.forChannel,
  },
  ask: state.ask,
  retry: state.retry,
  actions: {
    setProposal: () => undefined,
    resolveProposal: () => undefined,
    resolveCard: () => undefined,
    dismissFromChannel: state.dismiss,
  },
}));

vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: state.access }),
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
    AskTurn: ({ exchange, busy }: { exchange: AskExchange; busy: boolean }) =>
      createElement(
        "Text",
        { testID: "answer", busy },
        `${exchange.question} ${exchange.answer?.text ?? ""}`,
      ),
  };
});
// The shared core (`useChannelAskCore`) reads these modules directly.
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreadsHeld: () => held,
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
  name,
  onAsk,
}: {
  stage: AskPostStage | null;
  name: string | null;
  onAsk: (ask: ChannelAsk) => void;
}) {
  const ask = useChannelAsk("c1", name);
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

async function draw(
  stage: AskPostStage | null = null,
  name: string | null = "general",
) {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ChannelAskBridge>
          <Channel
            stage={stage}
            name={name}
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
    state.busy = new Set();
    state.ask.mockReset();
    state.forChannel.mockClear();
    state.dismiss.mockReset();
    seen = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
    rolePreviewStore.stop();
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
    // The name is drawn in two halves and heard as one.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          `${ASK_COPY.name}. ${ASK_COPY.only_you}.`,
      ),
    ).not.toHaveLength(0);
    expect(words).toContain("when is formal");
    expect(words).toContain("Formal is Saturday, April 11.");
  });

  it("asks from here, under the message the screen names, in this channel's thread, kept (#8548)", async () => {
    await draw();
    seen!.send!("when is formal", "m2");
    expect(state.forChannel).toHaveBeenCalledWith("c1", {
      kind: "channel",
      id: "c1",
    });
    expect(state.ask).toHaveBeenCalledWith(
      "thread-1",
      "when is formal",
      expect.objectContaining({
        channelId: "c1",
        channelName: "general",
        afterMessage: "m2",
        save: true,
      }),
    );
  });

  it("carries no channel's name from a direct conversation", async () => {
    await draw(null, null);
    seen!.send!("when is formal", "m2");
    expect(state.forChannel).toHaveBeenCalledWith("c1", null);
    expect(state.ask).toHaveBeenCalledWith(
      "thread-1",
      "when is formal",
      expect.objectContaining({ channelId: "c1", channelName: null }),
    );
  });

  it("waits on this channel's own last question, never another channel's", async () => {
    state.busy = new Set(["c2"]);
    await draw();
    expect(seen!.busy).toBe(false);
    act(() => tree!.unmount());
    state.busy = new Set(["c1"]);
    await draw();
    expect(seen!.busy).toBe(true);
    const [answer] = tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === "answer",
    );
    expect(answer!.props.busy).toBe(true);
  });

  it("draws nothing and asks nothing without Ask", async () => {
    state.access = "no";
    await draw();
    expect(seen!.send).toBeNull();
    expect(screenText(tree!)).not.toContain(ASK_COPY.only_you);
  });

  it("draws nothing and asks nothing while an officer views the chapter as a role", async () => {
    rolePreviewStore.start({
      chapterId: "ch-1",
      roleId: "r1",
      roleName: "Social chair",
      permissions: ["ai:use"],
      returnTo: "/settings-page?page=roles",
    });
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
