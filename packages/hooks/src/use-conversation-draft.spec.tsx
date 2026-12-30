/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  leaveFirstMessage,
  stageFirstMessage,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import { stageWords } from "@repo/chat-core/staged-words";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  COMPOSER_CARD_WORDS,
  FIRST_MESSAGE_WORDS,
  NO_DRAFT_PICKS,
} from "@repo/validation";
import { useConversationDraft } from "./use-conversation-draft";

const send = vi.fn(async () => undefined as unknown);
const setDraft = vi.fn();
const setDraftPicks = vi.fn();
const tellFirstMessage = vi.fn();
const toast = vi.fn();

const FROM_MAYA = { id: "m1", sender_id: "u2" } as ChatMessage;

type Over = {
  draft?: string;
  canPost?: boolean;
  canSend?: boolean;
  wordsReady?: boolean;
  viewerId?: string;
};
const open = (first: Over = {}) =>
  renderHook(
    (over: Over) =>
      useConversationDraft({
        channelId: "c1",
        viewerId: over.viewerId ?? "me",
        canPost: over.canPost ?? true,
        canSend: over.canSend ?? true,
        wordsReady: over.wordsReady ?? true,
        chat: {
          draft: over.draft ?? "",
          draftPicks: NO_DRAFT_PICKS,
          send,
          setDraft,
        },
        setDraftPicks,
        tellFirstMessage,
        toast,
      }),
    { initialProps: first },
  );
const settled = () => act(async () => undefined);

describe("useConversationDraft", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    send.mockResolvedValue(undefined);
    takeFirstMessage("c1");
  });

  it("sends New message's words once the member can send, and only once", async () => {
    stageFirstMessage("c1", "Hey Maya", undefined, "me");
    const { rerender } = open({ canSend: false });
    expect(send).not.toHaveBeenCalled();
    rerender({ canSend: true });
    rerender({ canSend: true, draft: "typing" });
    await settled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "Hey Maya",
      expect.objectContaining({ keepDraft: true }),
    );
  });

  it("leaves words for a conversation that takes none in its box, after what is there", async () => {
    const taken = vi.fn();
    leaveFirstMessage("c1", "Hey Maya", taken, "me");
    const { rerender } = open({ canPost: false, wordsReady: false });
    await settled();
    expect(setDraft).not.toHaveBeenCalled();
    rerender({ canPost: false, wordsReady: true, draft: "Rides?" });
    expect(setDraft).toHaveBeenCalledExactlyOnceWith("Rides? Hey Maya");
    expect(taken).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it("never sends words someone else wrote on this device", async () => {
    stageFirstMessage("c1", "Hey Maya", undefined, "someone-else");
    open();
    await settled();
    expect(send).not.toHaveBeenCalled();
  });

  it("puts words that couldn't be queued in an empty box, and leaves a full one alone", async () => {
    send.mockRejectedValue(new Error("full"));
    stageFirstMessage("c1", "Hey Maya", undefined, "me");
    const { unmount } = open();
    await settled();
    expect(setDraft).toHaveBeenCalledWith("Hey Maya");
    expect(tellFirstMessage).toHaveBeenLastCalledWith(
      FIRST_MESSAGE_WORDS.inComposer,
    );
    unmount();
    setDraft.mockClear();
    stageFirstMessage("c1", "Hey Maya", undefined, "me");
    open({ draft: "half a thought" });
    await settled();
    expect(setDraft).not.toHaveBeenCalled();
    expect(tellFirstMessage).toHaveBeenLastCalledWith(
      FIRST_MESSAGE_WORDS.inNewMessage,
    );
  });

  it("adds a link sent here after what is written, once the draft is in", () => {
    stageWords("c1", "https://frapp.live/x");
    const { rerender } = open({ wordsReady: false });
    expect(setDraft).not.toHaveBeenCalled();
    rerender({ wordsReady: true, draft: "See this" });
    expect(setDraft).toHaveBeenCalledTimes(1);
    expect(setDraft.mock.calls[0]?.[0]).toMatch(
      /^See this\s+https:\/\/frapp\.live\/x/,
    );
  });

  it("says so instead where the member can't post", () => {
    stageWords("c1", "https://frapp.live/x");
    open({ canPost: false });
    expect(setDraft).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      line: COMPOSER_CARD_WORDS.unavailable,
    });
  });

  it("mentions a message's sender after the draft as it is when picked", () => {
    const { result, rerender } = open({ draft: "Hi" });
    const mention = result.current;
    rerender({ draft: "Hi there" });
    // The same function while typing, so no row's menu is built again.
    expect(result.current).toBe(mention);
    act(() => mention(FROM_MAYA, "Maya Kim"));
    expect(setDraft).toHaveBeenCalledWith("Hi there @Maya Kim ");
    expect(setDraftPicks).toHaveBeenCalledWith({
      ...NO_DRAFT_PICKS,
      people: [expect.objectContaining({ user_id: "u2" })],
    });
  });

  it("mentions nobody for a message with no sender", () => {
    const { result } = open();
    act(() =>
      result.current({ id: "m2", sender_id: null } as never, "Someone"),
    );
    expect(setDraft).not.toHaveBeenCalled();
    expect(setDraftPicks).not.toHaveBeenCalled();
  });
});
