import { describe, expect, it } from "vitest";
import { COMPOSER_WORDS } from "@repo/validation";
import { COMPOSER_AT_REST, composerModel } from "./composer-model";
import { COMPOSER_STATES, COMPOSER_STATE_WORDS } from "./composer-states";

describe("the composer model against the shared states (#7626)", () => {
  it.each(COMPOSER_STATES.map((s) => [s.name, s] as const))(
    "%s",
    (_name, s) => {
      const model = composerModel(s.input);
      expect(model.parts).toEqual(s.expect.parts);
      expect(model.box).toEqual(s.expect.box);
      expect(model.send.state).toBe(s.expect.send);
      expect(model.send.press).toBe(s.expect.press);
      expect(model.send.glyph).toBe(s.expect.glyph);
    },
  );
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

  it("makes the plus a menu, the GIF picker itself, or nothing", () => {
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
      error: "e",
      files: 1,
      target: "reply",
      held: "h",
      adds: { photos: true, gif: false, forms: 0 },
    });
    expect(model.parts).toEqual([
      "drop",
      "error",
      "staged",
      "target",
      "status",
      "box",
    ]);
  });

  it("names Send Save, with a check, while editing", () => {
    const model = at({ text: COMPOSER_STATE_WORDS.edited, target: "edit" });
    expect(model.send.glyph).toBe("save");
    expect(model.send.label).toBe(COMPOSER_WORDS.saveEdit);
  });
});
