import { ASK_COPY } from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  said,
} from "../../testing/parts";
import { intelligenceMarkLook } from "./intelligence-mark.look";
import * as phone from "./intelligence-mark.phone";
import { intelligenceMarkStates } from "./intelligence-mark.states";
import * as web from "./intelligence-mark.web";

describe.each(Object.entries(intelligenceMarkStates))("%s", (_, state) => {
  it("looks alike on both, and reads as the whole name", () => {
    const onWeb = draw(web.IntelligenceMark, state);
    const onPhone = draw(phone.IntelligenceMark, state);
    const drawn = drawnAlike(intelligenceMarkLook, onWeb, onPhone);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    expect(said(onWeb)).toBe(ASK_COPY.name);
    expect(said(onPhone)).toBe(ASK_COPY.name);
  });
});

it("takes the name's place in a line, and changes none of its words", () => {
  const words = `Ask ${ASK_COPY.name} about "banquet"`;
  const onWeb = draw(web.WithMark, { words });
  const onPhone = draw(phone.WithMark, { words });
  expect(said(onWeb)).toBe(words);
  expect(said(onPhone)).toBe(words);
  expect(partsOnWeb(intelligenceMarkLook, onWeb)).toEqual(["name", "second"]);
  expect(partsOnPhone(intelligenceMarkLook, onPhone)).toEqual([
    "name",
    "second",
  ]);
});

it("leaves words that don't say it as they are", () => {
  const line = () => (
    <p>
      <web.WithMark words="Search" />
    </p>
  );
  const drawn = draw(line, {});
  expect(said(drawn)).toBe("Search");
  expect(partsOnWeb(intelligenceMarkLook, drawn)).toEqual([]);
});
