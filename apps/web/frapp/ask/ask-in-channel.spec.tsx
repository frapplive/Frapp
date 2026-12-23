import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange } from "@repo/hooks";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { ASK_COPY, ASK_POST_COPY } from "@repo/validation";

const state = vi.hoisted(() => ({
  exchanges: [] as AskExchange[],
  busy: new Set<string>(),
  forChannel: vi.fn(),
  dismiss: vi.fn(),
  ask: vi.fn(),
  post: vi.fn(),
}));

// The shared core (`useChannelAskCore`) reads the threads from here directly;
// which thread a channel's question goes into is their store's own spec.
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreadsHeld: () => HELD,
}));
const HELD = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: [] } }),
}));
vi.mock("./meet-dialog", () => ({
  useMeetGate: () => ({ ensureConsent: async () => true, consentDialog: null }),
}));
// The answer's own drawing has the thread pane's specs.
vi.mock("./ask-answer", () => ({
  AskTurn: ({ exchange }: { exchange: AskExchange }) => (
    <p>{exchange.answer?.text ?? exchange.preview}</p>
  ),
}));

import {
  FrappClientProvider,
  useAskPostInComposer,
  useAskPostStage,
} from "@repo/hooks";
import {
  AskInChannelBridge,
  ChannelAskTurn,
  useChannelAsk,
  useChannelAskStore,
  useChannelAskTurns,
  useDismissChannelTurn,
} from "./ask-in-channel";

Object.assign(HELD, {
  store: {
    subscribe: () => () => undefined,
    channelTurns: () => state.exchanges,
    busyChannels: () => state.busy,
    forChannel: state.forChannel,
  },
  ask: state.ask,
  retry: vi.fn(),
  actions: {
    setProposal: vi.fn(),
    resolveProposal: vi.fn(),
    resolveCard: vi.fn(),
    dismissFromChannel: state.dismiss,
  },
});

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

/** A conversation as `conversation.tsx` wires it, its composer's strip as text. */
function Channel({
  sendNote,
  clearDraft,
}: {
  sendNote: (note: string) => void;
  clearDraft: () => void;
}) {
  const places = useChannelAskTurns("c1");
  const ask = useChannelAsk("c1");
  const [target, setTarget] = useState<ComposerTarget | null>(null);
  const stage = useAskPostStage({
    channelId: "c1",
    store: useChannelAskStore(),
    dismiss: useDismissChannelTurn(),
  });
  const { askPost, cancel } = useAskPostInComposer({
    stage,
    target,
    setTarget,
    sendNote,
    clearDraft,
  });
  return (
    <>
      <p data-testid="asks">{ask ? (ask.busy ? "busy" : "asks") : "no"}</p>
      <button
        type="button"
        onClick={() =>
          ask?.send({
            channelName: "general",
            question: "and who?",
            after: "m3",
          })
        }
      >
        Send
      </button>
      {places.map((place) => (
        <ChannelAskTurn key={place.id} id={place.id} post={stage} />
      ))}
      {target?.kind === "ask" ? (
        <section aria-label="strip">
          <p>{target.text}</p>
          {askPost?.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <button
            type="button"
            onClick={() => askPost?.post("bring a date", [])}
          >
            {askPost?.warned ? ASK_POST_COPY.post_anyway : ASK_POST_COPY.post}
          </button>
          <button type="button" onClick={cancel}>
            {ASK_POST_COPY.cancel}
          </button>
        </section>
      ) : null}
    </>
  );
}

function draw(access: "yes" | "no" = "yes") {
  const sendNote = vi.fn();
  const clearDraft = vi.fn();
  const view = render(
    <FrappClientProvider client={{ POST: state.post } as never} chapterId="c">
      <QueryClientProvider client={new QueryClient()}>
        <AskInChannelBridge access={access}>
          <Channel sendNote={sendNote} clearDraft={clearDraft} />
        </AskInChannelBridge>
      </QueryClientProvider>
    </FrappClientProvider>,
  );
  return { ...view, sendNote, clearDraft };
}

/** `@Frapp` in a channel of the new chat (3E9, #7370; R11Channel). */
describe("an answer asked from a channel", () => {
  beforeEach(() => {
    state.exchanges = [turn()];
    state.busy = new Set();
    state.forChannel.mockReset().mockReturnValue("k1");
    state.dismiss.mockReset();
    state.ask.mockReset();
    state.post.mockReset();
  });

  it("is drawn for its asker alone, quoting the question, in the gold frame", () => {
    draw();
    const row = screen.getByRole("article", {
      name: `${ASK_COPY.name}. ${ASK_COPY.only_you}.`,
    });
    // One line reads the whole name, then who sees it.
    expect(row.querySelector("p")).toHaveTextContent(
      `${ASK_COPY.name}${ASK_COPY.only_you}`,
    );
    expect(row).toHaveTextContent("when is formal");
    expect(row).toHaveTextContent("Formal is Saturday, April 11.");
    expect(row.className).toContain("fr:border-dashed");
    expect(row.className).toContain("fr:border-house-gold-line");
  });

  it("draws nothing, and asks nothing, for a member without Ask", () => {
    draw("no");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.getByTestId("asks")).toHaveTextContent("no");
  });

  it("asks in this channel's thread, kept, with the channel as its chip", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.forChannel).toHaveBeenCalledWith("c1", {
      kind: "channel",
      id: "c1",
    });
    expect(state.ask).toHaveBeenCalledWith(
      "k1",
      "and who?",
      expect.objectContaining({
        save: true,
        channelId: "c1",
        channelName: "general",
        afterMessage: "m3",
      }),
    );
  });

  it("waits only for this channel's own question", () => {
    state.busy = new Set(["c2"]);
    const { unmount } = draw();
    expect(screen.getByTestId("asks")).toHaveTextContent("asks");
    unmount();
    state.busy = new Set(["c1"]);
    draw();
    expect(screen.getByTestId("asks")).toHaveTextContent("busy");
  });

  it("only draws the turns asked in this channel and not dismissed", () => {
    state.exchanges = [
      turn(),
      turn({
        id: "t2",
        origin: { channelId: "c2", at: "2026-12-13T12:00:00Z" },
      }),
      turn({
        id: "t3",
        origin: {
          channelId: "c1",
          at: "2026-12-13T12:00:00Z",
          dismissed: true,
        },
      }),
      turn({ id: "t4", origin: undefined }),
    ];
    draw();
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("is taken out of the channel by Dismiss", async () => {
    draw();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: ASK_COPY.dismiss }));
    expect(state.dismiss).toHaveBeenCalledWith("t1");
  });

  it("offers nothing to post while it is still being answered", () => {
    state.exchanges = [turn({ phase: "working", answer: null })];
    draw();
    expect(
      screen.queryByRole("button", { name: ASK_POST_COPY.action }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: ASK_COPY.dismiss }),
    ).not.toBeInTheDocument();
  });

  it("is checked, waits in the box with its warning, posts, and the note follows", async () => {
    let answerCheck!: (value: unknown) => void;
    state.post
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerCheck = resolve;
          }),
      )
      .mockResolvedValueOnce({
        data: { posted: true, restricted: [] },
        response: { ok: true, status: 200 },
      });
    const user = userEvent.setup();
    const { sendNote, clearDraft } = draw();
    await user.click(
      screen.getByRole("button", { name: ASK_POST_COPY.action }),
    );
    // Checking, said where the action was.
    expect(await screen.findByRole("status")).toHaveTextContent(
      ASK_POST_COPY.checking,
    );
    expect(state.post).toHaveBeenCalledWith("/v1/ai/ask/posts", {
      body: {
        channel_id: "c1",
        receipt: "receipt-1",
        confirm: false,
        acknowledged: [],
      },
    });
    await act(async () =>
      answerCheck({
        data: {
          posted: false,
          restricted: [{ key: "s1", kind: "channel", title: "Cabinet" }],
        },
        response: { ok: true, status: 200 },
      }),
    );
    const strip = await screen.findByRole("region", { name: "strip" });
    expect(strip).toHaveTextContent("Formal is Saturday, April 11.");
    expect(strip).toHaveTextContent(ASK_POST_COPY.confirm);
    expect(strip).toHaveTextContent(`${ASK_POST_COPY.warning}: Cabinet.`);
    // The action steps aside while the answer waits.
    expect(
      screen.queryByRole("button", { name: ASK_POST_COPY.action }),
    ).not.toBeInTheDocument();

    await user.click(
      within(strip).getByRole("button", { name: ASK_POST_COPY.post_anyway }),
    );
    await waitFor(() => expect(state.dismiss).toHaveBeenCalledWith("t1"));
    expect(state.post).toHaveBeenLastCalledWith("/v1/ai/ask/posts", {
      body: {
        channel_id: "c1",
        receipt: "receipt-1",
        confirm: true,
        acknowledged: ["s1"],
      },
    });
    await waitFor(() =>
      expect(sendNote).toHaveBeenCalledWith("bring a date", []),
    );
    expect(clearDraft).toHaveBeenCalledOnce();
    // The note goes only after the post landed.
    expect(sendNote.mock.invocationCallOrder[0]).toBeGreaterThan(
      state.post.mock.invocationCallOrder[1]!,
    );
    expect(
      screen.queryByRole("region", { name: "strip" }),
    ).not.toBeInTheDocument();
  });

  it("puts the action back when its Cancel drops it, posting nothing", async () => {
    state.post.mockResolvedValueOnce({
      data: { posted: false, restricted: [] },
      response: { ok: true, status: 200 },
    });
    const user = userEvent.setup();
    const { sendNote } = draw();
    await user.click(
      screen.getByRole("button", { name: ASK_POST_COPY.action }),
    );
    const strip = await screen.findByRole("region", { name: "strip" });
    await user.click(
      within(strip).getByRole("button", { name: ASK_POST_COPY.cancel }),
    );
    expect(
      screen.queryByRole("region", { name: "strip" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ASK_POST_COPY.action }),
    ).toBeVisible();
    expect(state.post).toHaveBeenCalledTimes(1);
    expect(state.dismiss).not.toHaveBeenCalled();
    expect(sendNote).not.toHaveBeenCalled();
  });

  it("sends no note when a post that failed is given up with Dismiss", async () => {
    state.post
      .mockResolvedValueOnce({
        data: { posted: false, restricted: [] },
        response: { ok: true, status: 200 },
      })
      .mockRejectedValueOnce(new Error("down"));
    const user = userEvent.setup();
    const { sendNote, clearDraft } = draw();
    await user.click(
      screen.getByRole("button", { name: ASK_POST_COPY.action }),
    );
    const strip = await screen.findByRole("region", { name: "strip" });
    await user.click(
      within(strip).getByRole("button", { name: ASK_POST_COPY.post }),
    );
    await waitFor(() => expect(state.post).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: ASK_COPY.dismiss }));
    await waitFor(() => expect(state.dismiss).toHaveBeenCalledWith("t1"));
    expect(sendNote).not.toHaveBeenCalled();
    expect(clearDraft).not.toHaveBeenCalled();
  });

  it("puts the action back when the check fails: the conversation says why in an error toast", async () => {
    state.post.mockRejectedValueOnce(new Error("down"));
    const user = userEvent.setup();
    draw();
    await user.click(
      screen.getByRole("button", { name: ASK_POST_COPY.action }),
    );
    await waitFor(() => expect(state.post).toHaveBeenCalled());
    expect(
      await screen.findByRole("button", { name: ASK_POST_COPY.action }),
    ).toBeVisible();
  });
});
