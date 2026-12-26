import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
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

it("darkens a role's color, so a pale one still shows on paper", () => {
  expect(seen("a role", "dot").backgroundColor).toBe(
    roleDot("#7ac29a")!.backgroundColor,
  );
  expect(seen("a role", "dot").backgroundColor).not.toBe("#7ac29a");
  expect(seen("a role with no color", "dot").backgroundColor).toBe(
    paper.underFar,
  );
});

it("has light words on a ticket's dark, and dark ones on a sheet or once picked", () => {
  expect(seen("a type to pick", "word").color).toBe(paper.inkLight);
  expect(seen("the type picked", "word").color).toBe(paper.ink);
  expect(seen("a role", "word").color).toBe(paper.ink);
});

it("reads on every type's color", () => {
  for (const { stub } of Object.values(ticket))
    expect(
      contrastRatio(parseHex(paper.ink)!, parseHex(stub)!),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
