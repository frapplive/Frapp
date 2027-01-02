import { describe, expect, it } from "vitest";
import { ASK_COPY, ASK_POST_COPY, COMPOSER_WORDS } from "@repo/validation";
import {
  COMPOSER_AT_REST,
  composerModel,
  dictationPlace,
  plusMediaRows,
  type ComposerInput,
} from "./composer-model";
import {
  COMPOSER_STATE_WORDS,
  COMPOSER_SURFACES,
  inputFor,
  statesFor,
  type ComposerSurface,
} from "./composer-states";

describe.each(["web", "phone"] as const satisfies readonly ComposerSurface[])(
  "the composer model against the shared states on %s (#7626, #7627)",
  (surface) => {
    it.each(statesFor(surface).map((s) => [s.name, s] as const))(
      "%s",
      (_name, s) => {
        const model = composerModel(inputFor(s, surface));
        expect(model.parts).toEqual(s.expect.parts);
        expect(model.quote).toBe(s.expect.quote ?? false);
        expect(model.uploads).toBe(s.expect.uploads ?? false);
        expect(model.card).toBe(s.expect.card ?? false);
        expect(model.box).toEqual(s.expect.box[surface]);
        expect(model.shape).toBe(surface === "web" ? "row" : s.expect.shape);
        expect(model.send.state).toBe(s.expect.send);
        expect(model.send.press).toBe(s.expect.press);
        expect(model.send.glyph).toBe(s.expect.glyph);
      },
    );
  },
);

describe("the composer's shape and its tools (#7627)", () => {
  const box = (
    shell: Pick<ComposerInput, "stacks" | "restsWithoutSend" | "offers">,
    over: Partial<ComposerInput>,
  ) =>
    composerModel({
      ...COMPOSER_AT_REST,
      ...shell,
      adds: { photos: true, gif: true, forms: 0 },
      roomLeft: 100,
      ...over,
    });
  /** Web's box where it is too narrow for one row (#8151). */
  const narrow = (over: Partial<ComposerInput>) =>
    box({ ...COMPOSER_SURFACES.web, stacks: true }, over);
  const phone = (over: Partial<ComposerInput>) =>
    box(COMPOSER_SURFACES.phone, over);

  it("is one row at rest and two while writing where it is narrow, with the plus first under the words", () => {
    expect(narrow({}).shape).toBe("row");
    expect(narrow({}).rows).toBeNull();
    const writing = narrow({ focused: true });
    expect(writing.shape).toBe("stacked");
    expect(writing.rows).toEqual({
      words: ["field"],
      tools: ["plus", "send"],
    });
  });

  it("stacks for a reply or photos waiting even with the field let go", () => {
    expect(narrow({ target: "reply" }).shape).toBe("stacked");
    expect(narrow({ files: 1 }).shape).toBe("stacked");
  });

  it("never stacks a shell that doesn't", () => {
    expect(
      composerModel({ ...COMPOSER_AT_REST, focused: true, multiline: true })
        .shape,
    ).toBe("row");
  });

  it("is one row on the phone whatever is written, waits or is replied to (#9140)", () => {
    for (const over of [
      { text: "a\nb", multiline: true, focused: true },
      { target: "reply" as const },
      { files: 1 },
    ]) {
      expect(phone(over).shape).toBe("row");
    }
  });

  it("keeps the mic in the well beside Send while there are words on the phone (#9544)", () => {
    expect(phone({}).box).toEqual(["plus", "field", "mic"]);
    expect(phone({ text: "  " }).box).toEqual(["plus", "field", "mic"]);
    expect(phone({ text: "hi" }).box).toEqual(["plus", "field", "mic", "send"]);
    // A photo can go with nothing said, or with something said on to it.
    expect(phone({ files: 1 }).box).toEqual(["plus", "field", "mic", "send"]);
    // Where there is no plus: an edit, a new message with nobody to add for,
    // a thread offline.
    expect(phone({ target: "edit", text: "hi" }).box).toEqual([
      "field",
      "mic",
      "send",
    ]);
    expect(
      phone({ adds: { photos: false, gif: false, forms: 0 }, text: "hi" }).box,
    ).toEqual(["field", "mic", "send"]);
    expect(phone({ hold: "h", text: "hi" }).box).toContain("mic");
    // An edit emptied of its words keeps Save, grey, to say why.
    expect(phone({ target: "edit", text: "" }).box).toContain("send");
    // Web's Send always shows, and it has no mic, whatever is written.
    expect(narrow({}).box).toEqual(["plus", "field", "send"]);
    expect(box(COMPOSER_SURFACES.web, { text: "hi" }).box).toEqual([
      "plus",
      "field",
      "send",
    ]);
  });

  it("starts Frapp Intelligence's dictation from its plus once there are words", () => {
    expect(dictationPlace("")).toBe("well");
    expect(dictationPlace("  ")).toBe("well");
    expect(dictationPlace("hi")).toBe("plus");
  });

  it("offers no mic to a forward, an answer to post, or a full or waiting field", () => {
    expect(phone({ target: "forward" }).box).not.toContain("mic");
    expect(phone({ target: "ask" }).box).not.toContain("mic");
    expect(phone({ roomLeft: 0 }).box).not.toContain("mic");
    expect(phone({ canSend: false }).box).not.toContain("mic");
    // Nothing lands in a field that waits: busy, or an edit or forward out.
    expect(phone({ busy: true }).box).not.toContain("mic");
    expect(phone({ target: "edit", sending: "edit" }).box).not.toContain("mic");
    expect(phone({ target: "forward", sending: "forward" }).box).not.toContain(
      "mic",
    );
  });

  it("draws Claude's two rows while listening, Send white to stop and send (Paul, 2026-12-14)", () => {
    const listening = phone({ text: "hi", dictation: "listening" });
    expect(listening.shape).toBe("stacked");
    expect(listening.box).toEqual(["heard", "cancel", "level", "stop", "send"]);
    expect(listening.rows).toEqual({
      words: ["heard"],
      tools: ["cancel", "level", "stop", "send"],
    });
    expect(listening.send).toMatchObject({ state: "ready", press: "send" });
    expect(listening.adds).toBe(false);
    // Nothing typed yet: the words are still coming, so Send still waits for them.
    expect(phone({ dictation: "listening" }).send.state).toBe("ready");
    const tidying = phone({ text: "hi", dictation: "tidying" });
    expect(tidying.box).toEqual(["heard", "cancel", "send"]);
    expect(tidying.send.state).toBe("ready");
    // A hold or a send already out still holds it.
    expect(
      phone({ text: "hi", dictation: "listening", hold: "h" }).send.state,
    ).toBe("off");
  });

  it("keeps an empty field one row whatever its placeholder wrapped to (Paul, 2026-12-14)", () => {
    // A long channel name wraps the placeholder, and the phone measures it.
    const empty = narrow({ multiline: true });
    expect(empty.shape).toBe("row");
    expect(empty.box[0]).toBe("plus");
    expect(empty.box.at(-1)).toBe("send");
    expect(narrow({ text: "a\nb", multiline: true }).shape).toBe("stacked");
  });

  it("starts the box with the plus and ends it with Send whenever it is one row", () => {
    for (const over of [
      {},
      { text: "hi" },
      { multiline: true },
      { needs: "n", text: "hi" },
    ]) {
      const m = narrow(over);
      expect(m.shape).toBe("row");
      expect(m.box[0]).toBe("plus");
      expect(m.box.at(-1)).toBe("send");
    }
  });

  it("shows a dictation notice over the box, not while dictating", () => {
    expect(phone({ dictated: true }).parts).toEqual(["dictated", "box"]);
    expect(phone({ dictated: true, dictation: "listening" }).parts).toEqual([
      "box",
    ]);
  });
});

describe("the composer model", () => {
  const at = (over: Partial<typeof COMPOSER_AT_REST>) =>
    composerModel({ ...COMPOSER_AT_REST, ...over });

  it("says why Send is grey, the hold first", () => {
    expect(at({}).send.why).toBe(COMPOSER_WORDS.nothingToSend);
    expect(at({ text: "hi", files: 1, uploading: true }).send.why).toBe(
      COMPOSER_WORDS.stillUploading,
    );
    expect(at({ needs: "n", hold: "h" }).send.why).toBe("h");
    expect(at({ text: "hi" }).send.why).toBeNull();
  });

  it("keeps files out of an edit or a forward, and counts them otherwise", () => {
    expect(at({ files: 1 }).empty).toBe(false);
    expect(at({ files: 1, target: "edit" }).empty).toBe(true);
    expect(
      at({ files: 1, uploading: true, target: "forward" }).send.state,
    ).toBe("ready");
  });

  it("waits, and doesn't say, while something is on its way or chat isn't ready", () => {
    expect(at({ text: "hi", busy: true }).send.press).toBe("wait");
    expect(at({ text: "hi", sending: "edit" }).send.press).toBe("wait");
    expect(at({ text: "hi", canSend: false }).send.press).toBe("wait");
  });

  it("locks the field while busy or while a forward is out, not while an edit saves", () => {
    expect(at({ busy: true }).fieldLocked).toBe(true);
    expect(at({ sending: "forward", target: "forward" }).fieldLocked).toBe(
      true,
    );
    expect(at({ sending: "edit", target: "edit" }).fieldLocked).toBe(false);
  });

  it("says the need only once it was pressed for, and the hold over it", () => {
    expect(at({ needs: "n" }).status).toEqual([]);
    expect(at({ needs: "n", needsSaid: true }).status).toEqual(["n"]);
    expect(at({ needs: "n", needsSaid: true, hold: "h" }).status).toEqual([
      "h",
      "n",
    ]);
    expect(at({ held: "why" }).status).toEqual(["why"]);
    // A refused forward stays said while a hold comes and goes.
    expect(
      at({ target: "forward", held: "refused", hold: "h" }).status,
    ).toEqual(["h", "refused"]);
  });

  it("says a grey Send's reason only while it is still the reason", () => {
    const uploading = COMPOSER_WORDS.stillUploading;
    expect(
      at({ text: "hi", files: 1, uploading: true, said: uploading }).status,
    ).toEqual([uploading]);
    // The photo landed: Send is ready and the line goes.
    expect(at({ text: "hi", files: 1, said: uploading }).status).toEqual([]);
    // Nothing written, then a photo picked.
    expect(at({ files: 1, said: COMPOSER_WORDS.nothingToSend }).status).toEqual(
      [],
    );
  });

  it("makes the plus everything the surface adds, the GIF picker itself, or nothing", () => {
    const adds = (photos: boolean, gif: boolean, forms: number) =>
      at({ adds: { photos, gif, forms } }).plus;
    expect(adds(true, false, 0)).toBe("menu");
    expect(adds(false, false, 2)).toBe("menu");
    expect(adds(false, true, 0)).toBe("gif");
    expect(adds(false, false, 0)).toBeNull();
    expect(
      at({ target: "edit", adds: { photos: true, gif: true, forms: 3 } }).plus,
    ).toBeNull();
    expect(
      at({ canSend: false, adds: { photos: true, gif: true, forms: 0 } }).plus,
    ).toBeNull();
  });

  it("draws the parts in one order, top to bottom", () => {
    const model = at({
      dragging: true,
      files: 1,
      target: "reply",
      held: "h",
      adds: { photos: true, gif: false, forms: 0 },
    });
    expect(model.parts).toEqual(["drop", "status", "box"]);
  });

  it("draws what is replied to, changed, forwarded or posted inside the box, never as a part over it (Paul, 2026-12-22, #8755)", () => {
    for (const target of ["reply", "edit", "forward", "ask"] as const) {
      expect(at({ target }).quote, target).toBe(true);
      expect(at({ target }).parts, target).toEqual(["box"]);
    }
    expect(at({}).quote).toBe(false);
    // A card waits as itself (#8187).
    expect(at({ target: "card" }).quote).toBe(false);
    // A reply's photos wait under it, in the same box.
    const both = at({ target: "reply", files: 1 });
    expect([both.quote, both.uploads]).toEqual([true, true]);
  });

  it("draws the photos waiting inside the box, never as a part over it (Paul, 2026-12-17)", () => {
    expect(at({ files: 2, uploading: true }).uploads).toBe(true);
    expect(at({ files: 2, uploading: true }).parts).toEqual(["box"]);
    expect(at({}).uploads).toBe(false);
    // Kept while editing or forwarding, and drawn again after.
    expect(at({ files: 2, target: "edit", text: "x" }).uploads).toBe(false);
    expect(at({ files: 2, target: "forward" }).uploads).toBe(false);
  });

  it('keeps Send grey with "Still uploading" until every photo is in', () => {
    const going = at({ text: "hi", files: 2, uploading: true });
    expect(going.send.state).toBe("off");
    expect(going.send.why).toBe(COMPOSER_WORDS.stillUploading);
    expect(at({ files: 2, uploading: false }).send.state).toBe("ready");
  });

  it("holds Send while a photo that didn't upload waits, with nothing over the box (#8544)", () => {
    const one = at({ text: "hi", files: 2, failed: [{ photo: true }] });
    expect(one.send.state).toBe("off");
    expect(one.send.why).toBe(COMPOSER_WORDS.photosFailed(1));
    // The shell's error toast says it once; the tile keeps its mark.
    expect(one.status).toEqual([]);
    expect(one.parts).toEqual(["box"]);
    // Said before "still uploading", since only the member can fix it.
    expect(
      at({
        files: 3,
        failed: [{ photo: true }, { photo: true }],
        uploading: true,
      }).send.why,
    ).toBe(COMPOSER_WORDS.photosFailed(2));
    // A forward carries no photos, so none of them holds it.
    expect(
      at({ files: 1, failed: [{ photo: true }], target: "forward" }).send.state,
    ).toBe("ready");
  });

  it("sends ahead of its uploads in a conversation, a failed one too, but never ahead of a pick (#9543)", () => {
    const ahead = { text: "hi", files: 2, sendsAhead: true };
    expect(at({ ...ahead, uploading: true }).send.state).toBe("ready");
    expect(at({ ...ahead, failed: [{ photo: true }] }).send.state).toBe(
      "ready",
    );
    const picking = at({ ...ahead, coming: true });
    expect(picking.send.state).toBe("off");
    expect(picking.send.why).toBe(COMPOSER_WORDS.stillUploading);
    // And a pick under way is a photo before it is a file, so no card joins.
    expect(at({ coming: true }).addsCards).toBe(false);
  });

  it("names Send Save, with a check, while editing", () => {
    const model = at({ text: COMPOSER_STATE_WORDS.edited, target: "edit" });
    expect(model.send.glyph).toBe("save");
    expect(model.send.label).toBe(COMPOSER_WORDS.saveEdit);
  });
});

describe("asking Frapp and posting its answer (#7370)", () => {
  it("says before Send that a question naming @Frapp is for the asker alone", () => {
    const model = composerModel({
      ...COMPOSER_AT_REST,
      text: "@Frapp when is formal?",
      asking: true,
    });
    expect(model.status).toEqual([ASK_COPY.only_you_hint]);
    expect(model.send.label).toBe(ASK_COPY.send_from_channel);
    expect(model.send.press).toBe("send");
  });

  it("posts an answer waiting with or without a note, Post anyway when warned", () => {
    const waiting = { ...COMPOSER_AT_REST, target: "ask" as const };
    expect(composerModel(waiting).send.label).toBe(ASK_POST_COPY.post);
    expect(composerModel(waiting).send.press).toBe("send");
    expect(composerModel({ ...waiting, warned: true }).send.label).toBe(
      ASK_POST_COPY.post_anyway,
    );
    const posting = composerModel({ ...waiting, sending: "post" });
    expect(posting.fieldLocked).toBe(true);
    expect(posting.send.press).toBe("wait");
    expect(composerModel(waiting).wordsOnly).toBe(true);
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
    expect(
      plusMediaRows({ model: open, cardWaiting: null, gifOff: "Offline" }),
    ).toEqual({ photo: free, gif: { disabled: true, detail: "Offline" } });
  });
});
