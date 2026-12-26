import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { glyphLook } from "./glyph.look";
import { Glyph as PhoneGlyph } from "./glyph.phone";
import { glyphStates } from "./glyph.states";
import { Glyph as WebGlyph } from "./glyph.web";

describe.each(Object.entries(glyphStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(glyphLook, draw(WebGlyph, props))).toEqual(draws);
    expect(partsOnPhone(glyphLook, draw(PhoneGlyph, props))).toEqual(draws);
  });

  it("is the same line on both", () => {
    const line = (root: ReturnType<typeof draw>) =>
      root.findAll(({ props: { d } }) => !!d)[0]!.props.d;
    expect(line(draw(PhoneGlyph, props))).toBe(line(draw(WebGlyph, props)));
  });
});
