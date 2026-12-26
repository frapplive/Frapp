import { AA_NORMAL, contrastRatio, paintOver, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { takeLook } from "./take.look";
import { Take as PhoneTake } from "./take.phone";
import { takeStates } from "./take.states";
import { Take as WebTake } from "./take.web";

describe.each(Object.entries(takeStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(takeLook, draw(WebTake, props))).toEqual(draws);
    expect(partsOnPhone(takeLook, draw(PhoneTake, props))).toEqual(draws);
  });

  it("is faint while it can't be pressed", () => {
    const { opacity } = styleOnPhone(takeLook, draw(PhoneTake, props), "frame");
    expect(opacity ?? 1).toBe(props.held ? 0.38 : 1);
  });
});

it("can be read when it is quiet, on whichever ticket it stands", () => {
  const drawn = draw(PhoneTake, { word: "Add", quiet: true });
  const style = (part: "frame" | "word") => styleOnPhone(takeLook, drawn, part);
  for (const { near } of Object.values(ticket))
    expect(
      contrastRatio(
        parseHex(style("word").color as string)!,
        paintOver(style("frame").backgroundColor as string, parseHex(near)!),
      ),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
