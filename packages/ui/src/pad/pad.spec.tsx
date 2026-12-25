import { paper } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { padLook } from "./pad.look";
import * as phone from "./pad.phone";
import { padLineStates } from "./pad.states";
import * as web from "./pad.web";

describe.each(Object.entries(padLineStates))("%s", (_, { props, draws }) => {
  it("draws its parts, and says the same words, on both", () => {
    const onWeb = draw(web.PadLine, props);
    const onPhone = draw(phone.PadLine, props);
    expect(partsOnWeb(padLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(padLook, onPhone)).toEqual(draws);
    expect(words(onPhone)).toEqual(words(onWeb));
  });
});

describe("a pad", () => {
  it("is bound along its top, on both", () => {
    const parts = [
      ...(["frame", "far", "under", "card", "band"] as const),
      ...(["seam", "stitch", "thread", "page", "margin"] as const),
    ];
    const props = { children: null };
    expect(partsOnWeb(padLook, draw(web.Pad, props))).toEqual(parts);
    expect(partsOnPhone(padLook, draw(phone.Pad, props))).toEqual(parts);
  });

  it("names what is under it, and how many", () => {
    const props = { children: "This week", count: "3" };
    expect(words(draw(web.PadHeading, props))).toEqual(["This week", "3"]);
    expect(words(draw(phone.PadHeading, props))).toEqual(["This week", "3"]);
  });

  const seen = (state: string, part: string) =>
    styleOnPhone(
      padLook,
      draw(phone.PadLine, padLineStates[state]!.props),
      part,
    );

  it("crosses out what is done", () => {
    expect(seen("one just ticked", "title").textDecorationLine).toBe(
      "line-through",
    );
    expect(seen("one to do", "title").textDecorationLine).toBeUndefined();
  });

  it("darkens the line that is open, and its words with it", () => {
    expect(seen("one that is open", "row").backgroundColor).toBe(
      paper.yellowPicked,
    );
    expect(seen("one that is open", "when").color).toBe(paper.ink);
  });

  it("says what is late in rust", () => {
    expect(seen("one that is late", "when").color).toBe(paper.inkRust);
  });
});
