import { SYSTEM_SENDER_ID } from "@repo/validation";
import { describe, expect, it, test, vi } from "vitest";
import {
  channelAllowsThreadReplies,
  messageCanStartThread,
  canActOnMessage,
  canChangeMessagePin,
  canDeleteMessage,
  canEditMessage,
  canReportMessage,
  copyableText,
  isOwnMessage,
  isOwnPostedAnswer,
  isCardMessage,
  messageGifToFavorite,
  notSentOf,
} from "./message-actions";
import type { ChatMessage } from "./types";

const VIEWER = "user-1";

describe("isOwnMessage", () => {
  it("is the viewer's message only when the sender is the viewer", () => {
    expect(isOwnMessage({ sender_id: VIEWER }, VIEWER)).toBe(true);
    expect(isOwnMessage({ sender_id: "user-2" }, VIEWER)).toBe(false);
  });

  it("never makes an authorless imported row anyone's, even for a null viewer", () => {
    expect(isOwnMessage({ sender_id: null }, null)).toBe(false);
    expect(isOwnMessage({ sender_id: null }, VIEWER)).toBe(false);
  });
});

describe("canActOnMessage", () => {
  it("needs a confirmed, undeleted row", () => {
    expect(canActOnMessage({ _status: "confirmed", is_deleted: false })).toBe(
      true,
    );
    expect(canActOnMessage({ _status: "pending", is_deleted: false })).toBe(
      false,
    );
    expect(canActOnMessage({ _status: "failed", is_deleted: false })).toBe(
      false,
    );
    expect(canActOnMessage({ _status: "confirmed", is_deleted: true })).toBe(
      false,
    );
  });
});

describe("canEditMessage", () => {
  it("never offers Edit on a minutes card, whose words may be the server's line (#7285)", () => {
    expect(canEditMessage({ sender_id: VIEWER, kind: "minutes" }, VIEWER)).toBe(
      false,
    );
  });

  it("offers Edit on your own text message", () => {
    expect(canEditMessage({ sender_id: VIEWER, kind: "text" }, VIEWER)).toBe(
      true,
    );
  });

  it("never on someone else's message, whatever the viewer can manage", () => {
    expect(canEditMessage({ sender_id: "user-2", kind: "text" }, VIEWER)).toBe(
      false,
    );
  });

  it("never on a card or an imported row", () => {
    expect(canEditMessage({ sender_id: VIEWER, kind: "poll" }, VIEWER)).toBe(
      false,
    );
    expect(
      canEditMessage({ sender_id: VIEWER, kind: "announcement" }, VIEWER),
    ).toBe(false);
    expect(
      canEditMessage({ sender_id: VIEWER, kind: "imported" }, VIEWER),
    ).toBe(false);
    expect(canEditMessage({ sender_id: null, kind: "imported" }, null)).toBe(
      false,
    );
  });
});

describe("canDeleteMessage", () => {
  it("offers Delete on your own message", () => {
    expect(canDeleteMessage({ sender_id: VIEWER }, VIEWER, false)).toBe(true);
  });

  it("offers Delete on anyone's message with channels:manage", () => {
    expect(canDeleteMessage({ sender_id: "user-2" }, VIEWER, true)).toBe(true);
    expect(canDeleteMessage({ sender_id: null }, VIEWER, true)).toBe(true);
  });

  it("withholds it otherwise", () => {
    expect(canDeleteMessage({ sender_id: "user-2" }, VIEWER, false)).toBe(
      false,
    );
    expect(canDeleteMessage({ sender_id: null }, VIEWER, false)).toBe(false);
  });

  // #3909: Frapp's entries in the audit log are never deleted, whoever asks;
  // a member's post there from before it was read-only still is.
  describe("in the audit log", () => {
    const entry = {
      sender_id: SYSTEM_SENDER_ID,
      kind: "system_audit" as const,
    };

    it("withholds it on Frapp's entries, even with channels:manage", () => {
      expect(canDeleteMessage(entry, VIEWER, true, true)).toBe(false);
    });

    it("still offers it on a member's post, by the usual rule", () => {
      const post = { sender_id: VIEWER, kind: "text" as const };
      expect(canDeleteMessage(post, VIEWER, false, true)).toBe(true);
      expect(
        canDeleteMessage({ ...post, sender_id: "user-2" }, VIEWER, true, true),
      ).toBe(true);
      expect(
        canDeleteMessage({ ...post, sender_id: "user-2" }, VIEWER, false, true),
      ).toBe(false);
    });

    it("leaves a Frapp notice elsewhere to channels:manage", () => {
      expect(canDeleteMessage(entry, VIEWER, true)).toBe(true);
    });
  });
});

describe("canChangeMessagePin", () => {
  it("is a channels:manage holder's control", () => {
    expect(canChangeMessagePin({ is_pinned: false }, true)).toBe(true);
    expect(canChangeMessagePin({ is_pinned: true }, true)).toBe(true);
    expect(canChangeMessagePin({ is_pinned: false }, false)).toBe(false);
  });

  // #3909: nothing in the audit log takes a new pin; one from before can go.
  it("in the audit log, only takes a pin off", () => {
    expect(canChangeMessagePin({ is_pinned: false }, true, true)).toBe(false);
    expect(canChangeMessagePin({ is_pinned: true }, true, true)).toBe(true);
    expect(canChangeMessagePin({ is_pinned: true }, false, true)).toBe(false);
  });
});

describe("a Frapp Intelligence answer posted to the channel (#4713)", () => {
  const SYSTEM = "00000000-0000-0000-0000-000000000000";
  const posted = (askedBy: unknown) => ({
    sender_id: SYSTEM,
    kind: "ask_answer" as const,
    payload: { asked_by: askedBy },
  });

  it("is the asker's to delete, though the row is the Frapp sender's", () => {
    expect(isOwnPostedAnswer(posted(VIEWER), VIEWER)).toBe(true);
    expect(canDeleteMessage(posted(VIEWER), VIEWER, false)).toBe(true);
  });

  it("is not another member's to delete without channels:manage", () => {
    expect(canDeleteMessage(posted("user-2"), VIEWER, false)).toBe(false);
    expect(canDeleteMessage(posted("user-2"), VIEWER, true)).toBe(true);
  });

  it("reads the asker from this kind alone, so a payload naming the viewer on another kind grants nothing", () => {
    const poll = {
      sender_id: "user-2",
      kind: "poll" as const,
      payload: { asked_by: VIEWER },
    };
    expect(isOwnPostedAnswer(poll, VIEWER)).toBe(false);
    expect(canDeleteMessage(poll, VIEWER, false)).toBe(false);
  });

  it("is nobody's for a signed-out viewer or a payload with no asker", () => {
    expect(isOwnPostedAnswer(posted(null), null)).toBe(false);
    expect(isOwnPostedAnswer(posted(undefined), VIEWER)).toBe(false);
    expect(
      isOwnPostedAnswer({ kind: "ask_answer", payload: null }, VIEWER),
    ).toBe(false);
  });

  it("is not the asker's to report, and is anyone else's", () => {
    const row = (askedBy: string) => ({
      ...posted(askedBy),
      _status: "confirmed" as const,
      is_deleted: false,
    });
    expect(canReportMessage(row(VIEWER), VIEWER)).toBe(false);
    expect(canReportMessage(row("user-2"), VIEWER)).toBe(true);
  });

  it("is a card, so it is never edited", () => {
    expect(isCardMessage({ kind: "ask_answer" })).toBe(true);
    expect(canEditMessage(posted(VIEWER), VIEWER)).toBe(false);
  });
});

describe("isCardMessage", () => {
  it("draws text and imported rows as text, cards as cards", () => {
    expect(isCardMessage({ kind: "text" })).toBe(false);
    expect(isCardMessage({ kind: "imported" })).toBe(false);
    expect(isCardMessage({ kind: null })).toBe(false);
    expect(isCardMessage({ kind: "poll" })).toBe(true);
    expect(isCardMessage({ kind: "event" })).toBe(true);
  });
});

describe("copyableText", () => {
  const base = {
    content: "hey **all**",
    kind: "text" as const,
    is_deleted: false,
  };

  it("copies the body as written", () => {
    expect(copyableText(base)).toBe("hey **all**");
    expect(copyableText({ ...base, kind: "imported" as const })).toBe(
      "hey **all**",
    );
  });

  it("copies a minutes card's note, and nothing when its words are the server's line (#7285)", () => {
    const minutes = { ...base, kind: "minutes" as const };
    expect(
      copyableText({ ...minutes, payload: { content_is_label: false } }),
    ).toBe("hey **all**");
    expect(
      copyableText({ ...minutes, payload: { content_is_label: true } }),
    ).toBeNull();
  });

  it("offers nothing for a card, a deleted message or an empty body", () => {
    expect(copyableText({ ...base, kind: "rush_signups" as const })).toBeNull();
    expect(copyableText({ ...base, kind: "poll" as const })).toBeNull();
    expect(copyableText({ ...base, is_deleted: true })).toBeNull();
    expect(copyableText({ ...base, content: "  \n" })).toBeNull();
  });
});

describe("notSentOf", () => {
  const drawn = (over: Partial<ChatMessage>) => {
    const does = { retry: vi.fn(), copy: vi.fn(), discard: vi.fn() };
    const { says, actions } = notSentOf(
      {
        content: "Hi all",
        kind: "text",
        is_deleted: false,
        ...over,
      } as ChatMessage,
      does,
    );
    for (const { onPress } of actions) onPress();
    return {
      does,
      says,
      offers: actions.map(({ label, track, danger = false }) => ({
        label,
        track,
        danger,
      })),
    };
  };
  const DELETE = { label: "Delete", track: "Delete", danger: true };

  it("offers another try, then to throw it away", () => {
    const { says, offers, does } = drawn({ _error: "Offline" });
    expect(says).toBe("Not sent");
    expect(offers).toEqual([
      { label: "Retry", track: "Retry", danger: false },
      DELETE,
    ]);
    expect(does.retry).toHaveBeenCalledOnce();
    expect(does.copy).not.toHaveBeenCalled();
    expect(does.discard).toHaveBeenCalledOnce();
  });

  it("offers the words of one that never can be, recorded apart from the menu's Copy", () => {
    const { says, offers, does } = drawn({ _final: true, _error: "No." });
    expect(says).toBe("No.");
    expect(offers).toEqual([
      { label: "Copy text", track: "Copy unsent text", danger: false },
      DELETE,
    ]);
    expect(does.copy).toHaveBeenCalledExactlyOnceWith(
      "Hi all",
      "Copy unsent text",
    );
    expect(does.retry).not.toHaveBeenCalled();
  });

  it("only throws away one with no words to copy", () => {
    expect(drawn({ _final: true, content: " " }).offers).toEqual([DELETE]);
  });
});

describe("message-thread access (#3785)", () => {
  test("Start thread is offered on a plain message, card included, and nowhere else", () => {
    const base = {
      thread_root_id: null,
      thread: null,
      is_deleted: false,
      kind: "text",
    };
    expect(messageCanStartThread(base)).toBe(true);
    expect(messageCanStartThread({ ...base, kind: "poll" })).toBe(true);
    expect(messageCanStartThread({ ...base, thread_root_id: "root" })).toBe(
      false,
    );
    expect(
      messageCanStartThread({
        ...base,
        thread: { reply_count: 1, last_reply_at: null, recent_sender_ids: [] },
      }),
    ).toBe(false);
    expect(messageCanStartThread({ ...base, is_deleted: true })).toBe(false);
    expect(messageCanStartThread({ ...base, kind: "imported" })).toBe(false);
  });

  test("any reader of a read-only channel may reply in its threads", () => {
    expect(
      channelAllowsThreadReplies({ can_post: false, is_read_only: true }),
    ).toBe(true);
    expect(channelAllowsThreadReplies({ can_post: true })).toBe(true);
    // The audit log takes no reply, whatever its row says (#6979).
    expect(
      channelAllowsThreadReplies({ can_post: true, is_audit_log: true }),
    ).toBe(false);
    expect(
      channelAllowsThreadReplies({ can_post: false, is_read_only: false }),
    ).toBe(false);
  });
});

describe("messageGifToFavorite", () => {
  const gif = {
    provider: "klipy",
    id: "dance",
    title: "Happy dance",
    url: "https://static.klipy.com/dance.gif",
    width: 498,
    height: 280,
  };
  const row = { _status: "confirmed" as const, is_deleted: false, gif };
  const forward = {
    message_id: "m0",
    channel_id: "c0",
    sender_id: "user-2",
    author_name: null,
    content: "",
    gif,
    attachment_count: 0,
    created_at: "2026-12-04T12:00:00Z",
    deleted: false,
    sender_blocked: false,
  };

  it("offers a confirmed row's own GIF", () => {
    expect(messageGifToFavorite(row)).toBe(gif);
  });

  it("offers nothing on a pending, failed or deleted row, or one with no GIF", () => {
    expect(messageGifToFavorite({ ...row, _status: "pending" })).toBeNull();
    expect(messageGifToFavorite({ ...row, _status: "failed" })).toBeNull();
    expect(messageGifToFavorite({ ...row, is_deleted: true })).toBeNull();
    expect(messageGifToFavorite({ ...row, gif: undefined })).toBeNull();
  });

  it("offers a forward's GIF unless its original is gone or its author blocked", () => {
    const forwarded = { ...row, gif: undefined, forwarded_from: forward };
    expect(messageGifToFavorite(forwarded)).toBe(gif);
    expect(
      messageGifToFavorite({
        ...forwarded,
        forwarded_from: { ...forward, deleted: true },
      }),
    ).toBeNull();
    expect(
      messageGifToFavorite({
        ...forwarded,
        forwarded_from: { ...forward, sender_blocked: true },
      }),
    ).toBeNull();
  });
});
