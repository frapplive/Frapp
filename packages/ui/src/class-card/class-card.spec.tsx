import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { TICKET_COLOURS } from "../look/colours";
import { classCardLook } from "./class-card.look";
import {
  ClassCard as PhoneClassCard,
  PressedClassCard as PhonePressed,
} from "./class-card.phone";
import { classCardStates } from "./class-card.states";
import {
  ClassCard as WebClassCard,
  PressedClassCard as WebPressed,
} from "./class-card.web";

vi.mock("next/link", () => ({ default: "a" }));

describe.each(Object.entries(classCardStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(classCardLook, draw(WebClassCard, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(classCardLook, draw(PhoneClassCard, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneClassCard, props))).toEqual(
      words(draw(WebClassCard, props)),
    );
  });
});

describe("what a class card looks like", () => {
  const FULL = classCardStates["a class with files"]!.props;

  it.each(TICKET_COLOURS)("can be read in %s", (color) => {
    const drawn = draw(PhoneClassCard, { ...FULL, color });
    const { stub, near, far } = ticket[color];
    const on = { code: [stub], name: [near, far], line: [near, far] };
    for (const [part, sides] of Object.entries(on))
      for (const side of sides)
        expect(
          contrastRatio(
            parseHex(styleOnPhone(classCardLook, drawn, part).color as string)!,
            parseHex(side)!,
          ),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

it("opens from anywhere on it, and is read in one line", () => {
  const card = {
    ...classCardStates["a class with files"]!.props,
    track: "backwork: class",
    label: "CSCI 1200, 14 files",
  };
  const onWeb = draw(WebPressed, { ...card, href: "/documents" });
  expect(onWeb.findByType("a").props).toMatchObject({
    href: "/documents",
    "aria-label": card.label,
  });
  const onOpen = vi.fn();
  const press = draw(PhonePressed, { ...card, onOpen }).findByType(Pressable);
  expect(press.props.accessibilityLabel).toBe(card.label);
  press.props.onPress();
  expect(onOpen).toHaveBeenCalledOnce();
});
