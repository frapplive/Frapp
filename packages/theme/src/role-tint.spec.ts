import { describe, expect, it } from "vitest";
import { contrastRatio, parseHex } from "@repo/color";
import { ROLE_COLOR_HEXES } from "@repo/validation";
import { roleBand, roleChipFill } from "./role-tint";
import { color } from "./tokens";

const ratio = (a: string, b: string) =>
  contrastRatio(parseHex(a)!, parseHex(b)!);

describe("role tint", () => {
  // The title chip sits on the card (a popout, the phone's sheet) and on a
  // pane (the full profile): its words, in the role's colour, read on it.
  it.each(ROLE_COLOR_HEXES)("%s reads at AA on its own chip", (hue) => {
    for (const surface of [color.float, color.pane, color.raised]) {
      expect(ratio(hue, roleChipFill(hue, surface))).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  // The band carries white controls on their own dark disc, but the band
  // itself must stay dark enough that the face's ring and the name below
  // read as one card.
  it.each(ROLE_COLOR_HEXES)(
    "%s band stays darker than the page text",
    (hue) => {
      expect(ratio(color.text, roleBand(hue))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("falls back to the held grey with no colour", () => {
    expect(roleBand(null)).toBe(color.held);
  });
});
