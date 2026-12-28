import { plateOf } from "@repo/theme/paper";
import { accent, size } from "@repo/theme/phone";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { chapterMarkLook } from "./chapter-mark.look";
import type { ChapterMarkProps } from "./chapter-mark.model";
import { ChapterMark as PhoneMark } from "./chapter-mark.phone";
import { chapterMarkStates } from "./chapter-mark.states";
import { ChapterMark as WebMark } from "./chapter-mark.web";

vi.mock("../around/around.phone", async () => ({
  useAccent: () => accent,
}));

const beta = { name: "Beta Theta Pi" };

describe.each(Object.entries(chapterMarkStates))("%s", (_, state) => {
  it("looks and reads alike on both, but for the plate's own ink", () => {
    const web = draw(WebMark, state);
    const phone = draw(PhoneMark, state);
    const { onWeb, onPhone } = drawnAlike(chapterMarkLook, web, phone);
    // The plate's ink is a style of its own on web, over the look's color.
    const own = web.findAll(({ props }) => !!props.style?.color)[0]?.props;
    const ink = own ? { color: own.style.color } : {};
    expect(ink).toEqual(state.on ? { color: plateOf(state.on).stub } : {});
    expect(
      onWeb.map(([part, style]) => [
        part,
        part === "letters" ? { ...(style as object), ...ink } : style,
      ]),
    ).toEqual(onPhone);
    expect(words(phone)).toEqual(words(web));
    expect(web.findAllByProps({ "aria-hidden": "true" })).toHaveLength(1);
    expect(
      phone.findAllByProps({ accessibilityElementsHidden: true }).length,
    ).toBeGreaterThan(0);
  });
});

it("shows the chapter's picture in place of its letters", () => {
  const props = { ...beta, logoUrl: "https://example.test/mark.png" };
  const web = draw(WebMark, props);
  const phone = draw(PhoneMark, props);
  expect(partsOnWeb(chapterMarkLook, web)).toEqual(["frame", "picture"]);
  expect(partsOnPhone(chapterMarkLook, phone)).toEqual(["frame", "picture"]);
  expect([...words(web), ...words(phone)]).toEqual([]);
  // In a list too, where letters say how wide it is.
  const { width, height } = styleOnPhone(
    chapterMarkLook,
    draw(PhoneMark, { ...props, size: "wide" }),
    "frame",
  );
  expect([width, height]).toEqual([size.mark, size.mark]);
});

it("keeps the letters of an organization that hides them out of it", () => {
  const fiji: ChapterMarkProps = {
    name: "Phi Gamma Delta",
    branding: { show_greek_letters: true },
  };
  for (const Mark of [WebMark, PhoneMark])
    expect(words(draw(Mark, fiji)).join("")).not.toContain("ΦΓΔ");
});

it("grows its letters with whatever holds it, set in the same place", () => {
  const filled: ChapterMarkProps = { ...beta, text: "ΒΘΠ", size: "fill" };
  const place = (Mark: typeof PhoneMark) => {
    const { x, y, fontSize } = draw(Mark, filled).findAll(
      ({ props }) => !!props.textAnchor,
    )[0]!.props;
    return { x, y, fontSize };
  };
  expect(place(WebMark)).toEqual(place(PhoneMark));
  expect(partsOnWeb(chapterMarkLook, draw(WebMark, filled))).toEqual([
    "frame",
    "picture",
    "shape",
  ]);
});

it("is as wide as its letters in a list, and has no corners of its own in a code", () => {
  const frame = (size: ChapterMarkProps["size"]) =>
    styleOnPhone(chapterMarkLook, draw(PhoneMark, { ...beta, size }), "frame");
  expect(frame("wide").width).toBeUndefined();
  expect(frame("wide").height).toBeUndefined();
  expect(frame("fill").borderRadius).toBeUndefined();
});
