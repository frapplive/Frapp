/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { stageCard, receiveStagedCard } from "@repo/chat-core/staged-card";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { useComposerCard } from "./use-composer-card";

const reads = vi.hoisted(() => ({
  event: undefined as
    | {
        members: number;
        left_out: string[];
        can_invite: boolean;
        can_require: boolean;
      }
    | undefined,
  document: undefined as { members: number; cant_open: number } | undefined,
}));
vi.mock("./use-documents", () => ({
  useDocumentChannelReach: (id: string | null) => ({
    data: id ? reads.document : undefined,
  }),
}));
vi.mock("./use-event-reach", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-reach")>()),
  useEventChannelReach: (id: string | null) => ({
    data: id ? reads.event : undefined,
  }),
}));

const card = (over: Partial<ComposerCard>): ComposerCard => ({
  kind: "task",
  made: false,
  recordId: "t1",
  face: { type: "Task", title: "Order pizza", meta: "" },
  send: { via: "shareTask", taskId: "t1" },
  ...over,
});
const TASK = card({});
const EVENT = card({
  kind: "event",
  recordId: "e1",
  face: { type: "Event", title: "Formal", meta: "" },
  send: { via: "shareEvent", eventId: "e1" },
});
const GIF = card({
  kind: "gif",
  recordId: null,
  send: { via: "gif", gif: {} as never },
});

const sendCard = vi.fn();
const toast = vi.fn();
const errorToast = vi.fn();
const report = vi.fn();

type Over = Partial<Parameters<typeof useComposerCard>[0]>;
const open = (first: Over = {}) =>
  renderHook(
    (over: Over) =>
      useComposerCard({
        channelId: "c1",
        viewerId: "me",
        canPost: true,
        inFront: true,
        isOffline: false,
        covered: false,
        nameOf: () => "Zach",
        sendCard,
        toasts: { toast, errorToast },
        warningTrack: "conversation: answer warning",
        report,
        ...over,
      }),
    { initialProps: first },
  );

describe("useComposerCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reads.event = undefined;
    reads.document = undefined;
    receiveStagedCard("c1", () => {})();
    // The card is kept per member and conversation for the visit.
    const { result, unmount } = open();
    act(() => result.current.setCard(null));
    unmount();
  });

  it("takes a card sent here once the conversation is the one in front", () => {
    stageCard("c1", TASK);
    const { result, rerender } = open({ inFront: false });
    expect(result.current.card).toBeNull();
    rerender({ inFront: true });
    expect(result.current.card).toEqual(TASK);
  });

  it("says so where the member can't post, and holds nothing", () => {
    stageCard("c1", TASK);
    const { result } = open({ canPost: false });
    expect(result.current.card).toBeNull();
    expect(errorToast).toHaveBeenCalledWith({
      line: COMPOSER_CARD_WORDS.unavailable,
    });
  });

  it("waits offline, unless the card has an outbox or something else holds the box", () => {
    const { result, rerender } = open({ isOffline: true });
    expect(result.current.hold).toBeNull();
    act(() => result.current.setCard(TASK));
    expect(result.current.hold).toEqual(expect.any(String));
    rerender({ isOffline: true, covered: true });
    expect(result.current.hold).toBeNull();
    rerender({ isOffline: false });
    expect(result.current.hold).toBeNull();
    rerender({ isOffline: true });
    act(() => result.current.setCard(GIF));
    expect(result.current.hold).toBeNull();
  });

  it("goes with its note, and leaves the box", async () => {
    sendCard.mockResolvedValue({ ok: true });
    const { result } = open();
    act(() => result.current.setCard(TASK));
    await act(() => result.current.send("for Friday", []));
    expect(sendCard).toHaveBeenCalledWith(TASK, {
      content: "for Friday",
      mentionPicks: [],
    });
    expect(result.current.card).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it("says a warning that came with a card that went", async () => {
    sendCard.mockResolvedValue({ ok: true, warning: "Posted without a note." });
    const { result } = open();
    act(() => result.current.setCard(TASK));
    await act(() => result.current.send("", []));
    expect(toast).toHaveBeenCalledWith({
      line: "Posted without a note.",
      track: "conversation: answer warning",
      lasting: true,
    });
    expect(result.current.card).toBeNull();
  });

  it("keeps a card that didn't go, and reports what the outbox refused", async () => {
    const cause = new Error("quota");
    sendCard.mockResolvedValue({ ok: false, cause });
    const { result } = open();
    act(() => result.current.setCard(TASK));
    await act(async () => {
      await expect(result.current.send("", [])).rejects.toThrow();
    });
    expect(report).toHaveBeenCalledWith(cause, { chat_send: "composer_card" });
    expect(result.current.card).toEqual(TASK);
    // A refusal the server explained is no outbox failure.
    report.mockClear();
    sendCard.mockResolvedValue({ ok: false, error: "No longer here." });
    await act(async () => {
      await expect(result.current.send("", [])).rejects.toThrow();
    });
    expect(report).not.toHaveBeenCalled();
  });

  it("offers Invite for the one person a shared event leaves out", () => {
    const { result, rerender } = open();
    act(() => result.current.setCard(EVENT));
    expect(result.current.invite).toBeNull();
    reads.event = {
      members: 12,
      left_out: ["u9"],
      can_invite: true,
      can_require: false,
    };
    rerender({});
    expect(result.current.invite).toMatchObject({
      open: false,
      eventId: "e1",
      eventName: "Formal",
      reach: reads.event,
    });
    expect(result.current.warn?.line).toBe(
      COMPOSER_CARD_WORDS.personNotInvited("Zach"),
    );
    act(() => result.current.warn?.action?.onPress());
    expect(result.current.invite?.open).toBe(true);
    // Everyone is in: the dialog has nothing left to ask.
    reads.event = { ...reads.event, left_out: [] };
    rerender({});
    expect(result.current.invite?.open).toBe(false);
    expect(result.current.warn).toBeNull();
  });

  it("says how many here can't open a document", () => {
    reads.document = { members: 30, cant_open: 2 };
    const { result } = open();
    act(() => result.current.setCard(card({ kind: "document" })));
    expect(result.current.warn?.line).toMatch(/2 of 30/);
    act(() => result.current.setCard(TASK));
    expect(result.current.warn).toBeNull();
  });
});
