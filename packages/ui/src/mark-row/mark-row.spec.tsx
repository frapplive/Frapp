import { accent } from "@repo/theme/phone";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { ChapterMark as PhoneMark } from "../chapter-mark/chapter-mark.phone";
import { ChapterMark as WebMark } from "../chapter-mark/chapter-mark.web";
import { markRowLook } from "./mark-row.look";
import { marksShown } from "./mark-row.model";
import { MarkRow as PhoneRow } from "./mark-row.phone";
import { markRowStates } from "./mark-row.states";
import { MarkRow as WebRow } from "./mark-row.web";

vi.mock("../around/around.phone", async () => ({
  useAccent: () => accent,
}));

describe.each(Object.entries(markRowStates))("%s", (_, state) => {
  it("draws the same marks on both, and counts the same rest", () => {
    const web = draw(WebRow, state);
    const phone = draw(PhoneRow, state);
    const marks = web.findAllByType(WebMark).map(({ props }) => props);
    expect(phone.findAllByType(PhoneMark).map(({ props }) => props)).toEqual(
      marks,
    );
    expect(partsOnPhone(markRowLook, phone)).toEqual(
      partsOnWeb(markRowLook, web),
    );
    // Web says every name, the ones it only counts too.
    const names = state.chapters.map(({ name }) => name).join(", ");
    expect(words(web)).toEqual([names, ...words(phone)]);
  });
});

it("draws one more than fits rather than count it", () => {
  const of = (count: number) =>
    marksShown(
      Array.from({ length: count }, (_, at) => at),
      3,
    );
  expect(of(4)).toEqual({ marks: [0, 1, 2, 3], more: 0 });
  expect(of(5)).toEqual({ marks: [0, 1, 2], more: 2 });
});
