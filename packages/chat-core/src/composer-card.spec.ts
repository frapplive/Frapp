import { describe, expect, it, vi } from "vitest";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import {
  composerCardEditLabel,
  composerCardKey,
  documentComposerCard,
  gifComposerCard,
  pollComposerCard,
  pollMessageWithNote,
  sendComposerCard,
  sharedTaskComposerCard,
} from "./composer-card";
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

  it("sends a GIF with its caption, and says so when it fails", async () => {
    const ctx = {} as ChatActionContext;
    const sent = vi.fn().mockResolvedValue(undefined);
    await expect(
      sendComposerCard(ctx, "c1", gifComposerCard(gif), { content: "Yes!" }, sent),
    ).resolves.toEqual({ ok: true });
    expect(sent).toHaveBeenCalledWith(gif, "Yes!");
    const failed = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(
      sendComposerCard(ctx, "c1", gifComposerCard(gif), null, failed),
    ).resolves.toMatchObject({ ok: false, error: "offline" });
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
