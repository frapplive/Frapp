import { createElement, type ReactNode } from "react";
import { color } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { decisionLook } from "./decision.look";
import { Decision as PhoneDecision } from "./decision.phone";
import { decisionStates } from "./decision.states";
import { Decision as WebDecision } from "./decision.web";

describe.each(Object.entries(decisionStates))("%s", (_, { props, draws }) => {
  it("draws its parts and says its words on both", () => {
    const [web, phone] = [draw(WebDecision, props), draw(PhoneDecision, props)];
    expect(partsOnWeb(decisionLook, web)).toEqual(draws);
    expect(partsOnPhone(decisionLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual(words(web));
  });
});

it("is green only when it passed, and its mark says so without the color", () => {
  const seen = (name: string) => {
    const drawn = draw(PhoneDecision, decisionStates[name]!.props);
    return {
      disc: styleOnPhone(decisionLook, drawn, "disc").backgroundColor,
      line: drawn.findAll(({ props: { d } }) => !!d)[0]!.props.d,
    };
  };
  const passed = seen("one that passed a vote");
  const failed = seen("one that didn't");
  const tabled = seen("one left for another day");
  expect(passed.disc).toBe(color.okWash);
  expect([failed.disc, tabled.disc]).toEqual([
    color.fillControl,
    color.fillControl,
  ]);
  expect(new Set([passed.line, failed.line, tabled.line]).size).toBe(3);
});

it("fills its bar with the share that was for it", () => {
  const { props } = decisionStates["one that passed a vote"]!;
  expect(
    styleOnPhone(decisionLook, draw(PhoneDecision, props), "fill").width,
  ).toBe("94%");
});

it("puts the press that takes it out around its cross alone", () => {
  const props = {
    ...decisionStates["one being written"]!.props,
    remove: (it: ReactNode) => createElement("nav", {}, it),
  };
  for (const drawn of [draw(PhoneDecision, props), draw(WebDecision, props)])
    expect(words(drawn.findByType("nav" as never))).toEqual([]);
});
