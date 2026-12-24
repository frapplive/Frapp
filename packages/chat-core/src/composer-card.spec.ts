import { describe, expect, it, vi } from "vitest";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import {
  composerCardEditLabel,
  composerCardFailure,
  composerCardSendError,
  composerCardKey,
  composerCardLanded,
  composerCardOfflineHold,
  markComposerCardLanded,
  documentComposerCard,
  minutesComposerCard,
  gifComposerCard,
  waitingGifSize,
  pollComposerCard,
  pollMessageWithNote,
  sendComposerCard,
  sharedTaskComposerCard,
  plusMediaRows,
} from "./composer-card";
import { PLUS_MENU_RECONNECT } from "./plus-menu";
import * as dispatch from "./dispatch";
import { COMPOSER_AT_REST, composerModel } from "./composer-model";
import { buildPollMessage } from "./polls";
import type { ChatActionContext } from "./chat-client";

const now = new Date("2026-12-17T12:00:00Z");
let n = 0;
const poll = (options = ["Friday", "Saturday"], multiple = false) =>
  buildPollMessage(
    { question: "Formal night?", options, closesAt: null, multiple },
    () => `o${++n}`,
  );
const gif = {
  id: "g1",
  url: "https://media.example/g1.gif",
  width: 200,
  height: 120,
  title: "Cheering",
} as Parameters<typeof gifComposerCard>[0];

describe("a card waiting in the composer (#8187)", () => {
  it("draws a poll's real face: question, options, round marks for one pick", () => {
    const card = pollComposerCard(poll(), now);
    expect(card.face.title).toBe("Formal night?");
    expect(card.face.options).toEqual(["Friday", "Saturday"]);
    expect(card.face.multiple).toBe(false);
    expect(card.made).toBe(true);
    expect(pollComposerCard(poll(["A", "B"], true), now).face.multiple).toBe(
      true,
    );
  });

  it("names its buttons after the thing: Edit poll, Change GIF, Open for a shared card", () => {
    expect(composerCardEditLabel(pollComposerCard(poll(), now))).toBe(
      "Edit poll",
    );
    expect(composerCardEditLabel(gifComposerCard(gif))).toBe("Change GIF");
    expect(
      composerCardEditLabel(
        sharedTaskComposerCard("t1", { title: "Sweep", meta: "" }),
      ),
    ).toBe("Open task");
    expect(COMPOSER_CARD_WORDS.remove("poll")).toBe("Remove poll");
  });

  it("gives an Update a new key, so the box pops it again", () => {
    const before = composerCardKey(pollComposerCard(poll(["A", "B"]), now));
    const same = composerCardKey(pollComposerCard(poll(["A", "B"]), now));
    const after = composerCardKey(pollComposerCard(poll(["A", "C"]), now));
    expect(same).toBe(before);
    expect(after).not.toBe(before);
  });

  it("puts the words in the poll's content as a note, and leaves a poll with none as it was", () => {
    const message = poll();
    expect(pollMessageWithNote(message, "  ")).toBe(message);
    const noted = pollMessageWithNote(message, "Vote by Friday");
    expect(noted.content).toBe("Vote by Friday");
    expect(noted.payload.question).toBe("Formal night?");
    expect(
      (noted.payload as { content_is_label?: boolean }).content_is_label,
    ).toBe(false);
  });

  it("marks a document with its file mark, never widening who can open it", () => {
    const card = documentComposerCard("d1", {
      name: "Bylaws",
      meta: "Chapter · 12 pages",
    });
    expect(card.face.mark).toBe("document");
    expect(card.send).toEqual({ via: "document", documentId: "d1" });
  });

  it("names posted minutes by their meeting, day and what they hold, and sends them as the server's card", async () => {
    const card = minutesComposerCard(
      {
        id: "m1",
        event_name: "Chapter",
        event_start_time: "2026-12-13T23:00:00Z",
        content: {
          decisions: [{}, {}, {}, {}, {}, {}],
          action_items: [{}, {}, {}, {}],
        },
      },
      "UTC",
    );
    expect(card).toMatchObject({
      kind: "minutes",
      made: false,
      recordId: "m1",
      face: {
        type: COMPOSER_CARD_WORDS.minutes,
        title: "Chapter",
        meta: "Sunday, December 13 · 6 decisions · 4 tasks",
        mark: "minutes",
      },
    });
    // Nothing counted is left out, never drawn as "0 tasks".
    expect(
      minutesComposerCard(
        {
          id: "m1",
          event_name: "Chapter",
          event_start_time: "2026-12-13T23:00:00Z",
          content: null,
        },
        "UTC",
      ).face.meta,
    ).toBe("Sunday, December 13");
    expect(composerCardEditLabel(card)).toBe(
      COMPOSER_CARD_WORDS.open(COMPOSER_CARD_WORDS.thing.minutes),
    );
    const sent = vi
      .spyOn(dispatch, "sendMinutes")
      .mockResolvedValue({ ok: true });
    const note = { content: "up now", mentionPicks: [] };
    await sendComposerCard({} as ChatActionContext, "c1", card, note, vi.fn());
    expect(sent).toHaveBeenCalledWith({}, "c1", "m1", note);
    sent.mockRestore();
  });

  it("draws the whole of a waiting GIF at its own shape, and cuts only a sliver", () => {
    const fit = { height: 100, width: 250, least: 50 };
    const size = (width: number, height: number) =>
      waitingGifSize({ width, height }, fit);
    expect(size(320, 200)).toEqual({ width: 160, height: 100 });
    // A phone's upright clip, whole.
    expect(size(270, 480)).toEqual({ width: 56, height: 100 });
    // A banner, whole: as wide as it may be, and shorter for it.
    expect(size(1000, 250)).toEqual({ width: 250, height: 63 });
    // Slivers keep a side that can be pressed.
    expect(size(100, 400)).toEqual({ width: 50, height: 100 });
    expect(size(900, 100)).toEqual({ width: 250, height: 50 });
    // A provider that sent no size: square, never NaN.
    expect(size(0, 0)).toEqual({ width: 100, height: 100 });
  });

  it("sends a GIF with its caption, and says so when it fails", async () => {
    const ctx = {} as ChatActionContext;
    const sent = vi.fn().mockResolvedValue(undefined);
    await expect(
      sendComposerCard(
        ctx,
        "c1",
        gifComposerCard(gif),
        { content: "Yes!" },
        sent,
      ),
    ).resolves.toEqual({ ok: true });
    expect(sent).toHaveBeenCalledWith(gif, "Yes!");
    const failed = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(
      sendComposerCard(ctx, "c1", gifComposerCard(gif), null, failed),
    ).resolves.toMatchObject({ ok: false, error: "offline" });
  });
});

describe("what the review of the waiting card caught (#8187)", () => {
  it("closes a waiting poll as long after Send as picked, not after it was added", async () => {
    const posted = vi
      .spyOn(dispatch, "postPoll")
      .mockResolvedValue({ ok: true });
    const card = pollComposerCard(
      buildPollMessage({
        question: "Formal night?",
        options: ["Friday", "Saturday"],
        closesAt: new Date(now.getTime() + 3_600_000),
        multiple: false,
      }),
      now,
      "1h",
    );
    expect(card.face.meta).toBe(COMPOSER_CARD_WORDS.closesIn("1 hour"));
    const sentAt = Date.now();
    await sendComposerCard(
      {} as ChatActionContext,
      "c1",
      card,
      {
        content: "@Devin Okafor which day?",
        mentionPicks: [{ user_id: "u2", label: "Devin Okafor" }],
      },
      vi.fn(),
    );
    const [, , message, picks] = posted.mock.calls[0]!;
    const closes = Date.parse(message.payload.closes_at!) - sentAt;
    expect(Math.round(closes / 60_000)).toBe(60);
    // The note's picked people go with it, as with every other card.
    expect(picks).toEqual([{ user_id: "u2", label: "Devin Okafor" }]);
    posted.mockRestore();
  });

  it("holds Send offline for a card with no outbox, never a poll or a GIF", () => {
    expect(composerCardOfflineHold(pollComposerCard(poll(), now))).toBeNull();
    expect(composerCardOfflineHold(gifComposerCard(gif))).toBeNull();
    expect(
      composerCardOfflineHold(
        sharedTaskComposerCard("t1", { title: "Book the venue", meta: "" }),
      ),
    ).toBe(PLUS_MENU_RECONNECT);
  });

  it("says why a card didn't send when the write gave a reason", () => {
    expect(composerCardFailure(new Error("")).line).toBe(
      COMPOSER_CARD_WORDS.couldntSend,
    );
    expect(
      composerCardFailure(new Error("That member left the chapter.")).line,
    ).toBe(`${COMPOSER_CARD_WORDS.couldntSend}. That member left the chapter.`);
  });

  it("offers Retry only where sending again could go through (#8279)", () => {
    const refused = composerCardSendError({
      error: "You can't post here",
      cause: { statusCode: 403, message: "You can't post here" },
    });
    expect(composerCardFailure(refused)).toEqual({
      line: `${COMPOSER_CARD_WORDS.couldntSend}. You can't post here.`,
      retry: false,
    });
    expect(
      composerCardFailure(
        composerCardSendError({ error: "", cause: { statusCode: 503 } }),
      ).retry,
    ).toBe(true);
    expect(
      composerCardFailure(
        composerCardSendError({ error: "", cause: { statusCode: 429 } }),
      ).retry,
    ).toBe(true);
    // No answer at all: the network dropped it, so it may go next time.
    expect(composerCardFailure(new Error("Network")).retry).toBe(true);
  });

  it("pops a card once, as it lands: a kept one shows as it is", () => {
    const card = pollComposerCard(poll(), now);
    expect(composerCardLanded(card)).toBe(false);
    markComposerCardLanded(card);
    expect(composerCardLanded(card)).toBe(true);
    // An Update is a new card, and lands again.
    expect(composerCardLanded({ ...card })).toBe(false);
  });

  it("takes no dropped photos while a card waits", () => {
    const model = composerModel({
      ...COMPOSER_AT_REST,
      adds: { photos: true, gif: true, forms: 3 },
      roomLeft: 100,
      target: "card",
      dragging: true,
    });
    expect(model.parts).not.toContain("drop");
  });
});

describe("the composer while a card waits (#8187)", () => {
  const at = (over: Partial<typeof COMPOSER_AT_REST>) =>
    composerModel({
      ...COMPOSER_AT_REST,
      adds: { photos: true, gif: true, forms: 3 },
      roomLeft: 100,
      target: "card",
      ...over,
    });

  it("draws the card inside the box, never as a strip over it", () => {
    expect(at({}).card).toBe(true);
    expect(at({}).parts).toEqual(["box"]);
    expect(at({ target: "reply" }).card).toBe(false);
  });

  it("sends the card alone, or with words as its note", () => {
    expect(at({}).send.state).toBe("ready");
    expect(at({ text: "Vote by Friday" }).send.state).toBe("ready");
  });

  it("keeps one card per message: the plus can't add another or a photo", () => {
    const model = at({});
    expect(model.plus).toBe("menu");
    expect(model.addsCards).toBe(false);
    expect(model.addsPhotos).toBe(false);
    const free = at({ target: null });
    expect(free.addsCards).toBe(true);
    expect(free.addsPhotos).toBe(true);
    // Photos waiting grey the rows that make a card.
    expect(at({ target: null, files: 1 }).addsCards).toBe(false);
  });

  it('holds Send with "Still editing" while its form is open again', () => {
    const model = at({ text: "x", cardEditing: true });
    expect(model.send.state).toBe("off");
    expect(model.send.why).toBe(COMPOSER_CARD_WORDS.stillEditing);
    expect(model.send.press).toBe("say");
  });

  it("offers the mic for its note on the phone, but not the camera", () => {
    const model = at({ stacks: true, offers: { mic: true, camera: true } });
    expect(model.box).toEqual(["field", "plus", "mic", "send"]);
  });
});

describe("Photo and GIF beside what waits (#8187)", () => {
  const open = { adds: true, addsCards: true, addsPhotos: true };
  const held = { adds: true, addsCards: false, addsPhotos: false };
  const free = { disabled: false, detail: undefined };

  it("offers both over an empty box", () => {
    expect(plusMediaRows({ model: open, cardWaiting: null })).toEqual({
      photo: free,
      gif: free,
    });
  });

  it("greys both under a card, saying to send it first", () => {
    const first = { disabled: true, detail: "Send the poll first" };
    expect(
      plusMediaRows({ model: held, cardWaiting: { kind: "poll" } }),
    ).toEqual({ photo: first, gif: first });
  });

  it("lets a GIF replace the one waiting, and no photo join it", () => {
    expect(
      plusMediaRows({ model: held, cardWaiting: { kind: "gif" } }),
    ).toEqual({
      photo: { disabled: true, detail: "Send the GIF first" },
      gif: free,
    });
  });

  it("greys a GIF beside photos, with no card to name", () => {
    expect(
      plusMediaRows({
        model: { ...held, addsPhotos: true },
        cardWaiting: null,
      }),
    ).toEqual({ photo: free, gif: { disabled: true, detail: undefined } });
  });

  it("puts the app's own reason first", () => {
    expect(
      plusMediaRows({
        model: held,
        cardWaiting: { kind: "poll" },
        photoOff: "Reconnect first",
        gifOff: "Up to 10 photos",
      }),
    ).toEqual({
      photo: { disabled: true, detail: "Reconnect first" },
      gif: { disabled: true, detail: "Up to 10 photos" },
    });
    expect(
      plusMediaRows({ model: open, cardWaiting: null, photoOff: "Offline" }),
    ).toEqual({ photo: { disabled: true, detail: "Offline" }, gif: free });
  });
});
