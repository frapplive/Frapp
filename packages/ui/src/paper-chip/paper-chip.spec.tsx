import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { paperChipLook } from "./paper-chip.look";
import { roleDot } from "./paper-chip.model";
import { PaperChip as PhoneChip } from "./paper-chip.phone";
import { paperChipStates } from "./paper-chip.states";
import { PaperChip as WebChip } from "./paper-chip.web";

describe.each(Object.entries(paperChipStates))("%s", (_, { props, draws }) => {
  it("draws its parts and its word on both", () => {
    expect(partsOnWeb(paperChipLook, draw(WebChip, props))).toEqual(draws);
    expect(partsOnPhone(paperChipLook, draw(PhoneChip, props))).toEqual(draws);
    expect(words(draw(PhoneChip, props))).toEqual([props.word]);
    expect(words(draw(WebChip, props))).toEqual([props.word]);
  });
});

const seen = (state: string, part: string) =>
  styleOnPhone(
    paperChipLook,
    draw(PhoneChip, paperChipStates[state]!.props),
    part,
  );

it("has its type's color as a dot, and all through once it is picked", () => {
  expect(seen("a type to pick", "dot").backgroundColor).toBe(ticket.pink.stub);
  expect(seen("a type to pick", "frame").backgroundColor).toBe(
    paper.labelNight,
  );
  expect(seen("the type picked", "frame").backgroundColor).toBe(
    ticket.pink.stub,
  );
});

it("lightens a role's color, so a deep one still shows on dark card", () => {
  expect(seen("a role", "dot").backgroundColor).toBe(
    roleDot("#7ac29a")!.backgroundColor,
  );
  expect(seen("a role", "dot").backgroundColor).not.toBe("#7ac29a");
  expect(seen("a role with no color", "dot").backgroundColor).toBe(
    paper.inkLightMuted,
  );
});

it("cuts one that opens a pick only past a second line, and a plain one never", () => {
  const word = "Recruitment and Membership Education";
  const lines = (end?: string) => {
    const on = draw(WebChip, { word, end });
    const classes = on.findAllByType("span")[1]!.props.className as string;
    const { numberOfLines } = draw(PhoneChip, { word, end }).findAllByType(
      Text,
    )[0]!.props;
    // A word gives way to nothing until it is told to.
    expect(classes).toContain("fr:shrink");
    return [classes.includes("fr:line-clamp-2"), numberOfLines];
  };
  expect(lines("opens")).toEqual([true, 2]);
  expect(lines()).toEqual([false, undefined]);
  expect(seen("a role", "frame")).toMatchObject({
    flexShrink: 1,
    maxWidth: "100%",
  });
});

it("has light words, and dark ones once it is picked", () => {
  expect(seen("a type to pick", "word").color).toBe(paper.inkLight);
  expect(seen("the type picked", "word").color).toBe(paper.ink);
  expect(seen("a role", "word").color).toBe(paper.inkLight);
});

it("reads on every type's color", () => {
  for (const { stub } of Object.values(ticket))
    expect(
      contrastRatio(parseHex(paper.ink)!, parseHex(stub)!),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
