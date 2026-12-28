import { type ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { heldLineLook } from "./held-line.look";
import { heldLineDrawn, type HeldLineProps } from "./held-line.model";
import { HeldLine as PhoneLine } from "./held-line.phone";
import { heldLineStates } from "./held-line.states";
import { HeldLine as WebLine } from "./held-line.web";

const both = (props: HeldLineProps) => ({
  web: draw(WebLine as ComponentType<HeldLineProps>, props),
  phone: draw(PhoneLine as ComponentType<HeldLineProps>, props),
});

// It stands on the phone bar's glass, where faint words measure 3.48:1.
it("says nothing faintly", () => {
  expect(JSON.stringify(heldLineLook.parts)).not.toContain("textFaint");
});

describe.each(Object.entries(heldLineStates))("%s", (_, { props, draws }) => {
  it("is what holds it, and how long is left", () => {
    expect(heldLineDrawn(props)).toMatchObject(draws);
  });

  it("looks and reads alike on both", () => {
    const { web, phone } = both(props);
    const { onWeb, onPhone } = drawnAlike(heldLineLook, web, phone);
    expect(onWeb.map(([part]) => part)).toEqual(
      draws.left ? ["row", "words", "left"] : ["row", "words"],
    );
    expect(onWeb).toEqual(onPhone);
    const says = [draws.words, ...(draws.left ? [draws.left] : [])];
    expect(words(web)).toEqual(says);
    expect(words(phone)).toEqual(says);
    expect(web.findByType(WebSymbol).props.name).toBe(draws.symbol);
    expect(phone.findByType(PhoneSymbol).props.name).toBe(draws.symbol);
  });

  it("is read out in one", () => {
    const { web, phone } = both(props);
    const label = "hold" in props ? props.hold.label : undefined;
    expect(web.findByProps({ role: "status" }).props["aria-label"]).toBe(label);
    expect(
      phone.findAllByProps({ accessible: true })[0]!.props.accessibilityLabel,
    ).toBe(label);
  });
});
