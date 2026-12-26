import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { TICKET_COLOURS } from "../look/colours";
import { fileTileLook } from "./file-tile.look";
import { FileTile as PhoneFileTile } from "./file-tile.phone";
import { fileTileStates } from "./file-tile.states";
import { FileTile as WebFileTile } from "./file-tile.web";

describe.each(Object.entries(fileTileStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(fileTileLook, draw(WebFileTile, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(fileTileLook, draw(PhoneFileTile, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneFileTile, props))).toEqual(
      words(draw(WebFileTile, props)),
    );
  });
});

it.each(TICKET_COLOURS)("can be read in %s", (color) => {
  const drawn = draw(PhoneFileTile, { says: "PDF", color });
  expect(
    contrastRatio(
      parseHex(styleOnPhone(fileTileLook, drawn, "letters").color as string)!,
      parseHex(
        styleOnPhone(fileTileLook, drawn, "frame").backgroundColor as string,
      )!,
    ),
  ).toBeGreaterThanOrEqual(AA_NORMAL);
});
