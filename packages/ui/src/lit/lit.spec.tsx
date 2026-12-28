import { matchWords } from "@repo/hooks/lit-words";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { litLook } from "./lit.look";
import { LitWords as PhoneWords } from "./lit.phone";
import { litStates } from "./lit.states";
import { LitWords as WebWords } from "./lit.web";

type Drawn = ReturnType<typeof draw>;
const images = (at: Drawn) =>
  at.findAllByType("img").map(({ props }) => props.src);
/** What is lit on web, and the emoji's images in it. */
const litIn = (text: string, query: string) => {
  const root = draw(WebWords, { text, words: matchWords(query) });
  const marks = root.findAllByType("mark");
  return { root, marks, lit: marks.map(said) };
};

describe.each(Object.entries(litStates))("%s", (_, state) => {
  it("lights the same words on both, with room round them on web alone", () => {
    const web = draw(WebWords, state);
    const phone = draw(PhoneWords, state);
    const { onWeb, onPhone } = drawnAlike(litLook, web, phone, undefined, {
      room: "",
    });
    expect(onWeb).toEqual(onPhone);
    expect(onWeb).toHaveLength(web.findAllByType("mark").length);
    expect(said(web)).toBe(state.text);
  });
});

it("lights every place a searched word appears, whatever its case", () => {
  const { root, lit } = litIn("Formal deposit for the formal", "formal");
  expect(lit).toEqual(["Formal", "formal"]);
  expect(said(root)).toBe("Formal deposit for the formal");
});

it("takes the longer word where two start at the same place", () => {
  expect(litIn("formally", "form formal").lit).toEqual(["formal"]);
});

it("lights nothing for a search of only spaces", () => {
  expect(litIn("house rules", "  ").lit).toEqual([]);
});

it("draws each emoji as Noto's, lit or not, keeping the words", () => {
  const { root, marks, lit } = litIn("Formal 🎉 at 7 👍🏽", "formal 👍🏽");
  expect(lit).toEqual(["Formal", "👍🏽"]);
  expect(images(root)).toEqual([
    "/emoji/16.0.0/1f389.png",
    "/emoji/16.0.0/1f44d-1f3fd.png",
  ]);
  expect(images(marks[1]!)).toEqual(["/emoji/16.0.0/1f44d-1f3fd.png"]);
  expect(images(litIn("house 🏠", "").root)).toEqual([
    "/emoji/16.0.0/1f3e0.png",
  ]);
});

it("never cuts an emoji: a word inside one lights it whole", () => {
  const { root, lit } = litIn("nice 👍🏽 and 👨‍👩‍👧", "👍 👨");
  expect(lit).toEqual(["👍🏽", "👨‍👩‍👧"]);
  expect(images(root)).toEqual([
    "/emoji/16.0.0/1f44d-1f3fd.png",
    "/emoji/16.0.0/1f468-200d-1f469-200d-1f467.png",
  ]);
  expect(said(root)).toBe("nice 👍🏽 and 👨‍👩‍👧");
});

it("lights the right letters when lowercasing would lengthen one", () => {
  expect(litIn("İlker Şahin said 👍🏽", "said 👍🏽").lit).toEqual(["said", "👍🏽"]);
});
