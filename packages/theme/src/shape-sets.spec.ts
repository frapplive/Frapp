import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHAPE,
  parseShape,
  radius,
  SHAPE_SET_ORDER,
  sendRadius,
  shapeSets,
  size,
  space,
} from "./tokens";

// Density, a member's own setting (#7947; began as corners and spacing, #6720).
describe("the density sets", () => {
  it("has Soft as the tokens, unchanged, and as what a member starts with", () => {
    expect(DEFAULT_SHAPE).toBe("soft");
    for (const [key, value] of Object.entries(shapeSets.soft.size)) {
      expect(value).toBe(size[key as keyof typeof size]);
    }
  });

  it("holds each set's values, and no corners", () => {
    expect(shapeSets.balanced).toEqual({
      size: { windowInset: 8, paneGap: 8, panePad: 24, screenInset: 12 },
    });
    expect(shapeSets.crisp).toEqual({
      size: { windowInset: 6, paneGap: 6, panePad: 20, screenInset: 10 },
    });
  });

  it("gets tighter, never looser, from one set to the next", () => {
    for (let index = 1; index < SHAPE_SET_ORDER.length; index += 1) {
      const looser = shapeSets[SHAPE_SET_ORDER[index - 1]!];
      const tighter = shapeSets[SHAPE_SET_ORDER[index]!];
      for (const key of Object.keys(
        looser.size,
      ) as (keyof typeof looser.size)[]) {
        expect(tighter.size[key]).toBeLessThan(looser.size[key]);
      }
    }
  });

  it("reads anything that isn't a set back as Soft", () => {
    expect(parseShape(null)).toBe("soft");
    expect(parseShape(undefined)).toBe("soft");
    expect(parseShape("bubbly")).toBe("soft");
    // What the preview's switch kept on a device, and its dropped set.
    expect(parseShape('{"set":"tighter","roundControls":false}')).toBe("soft");
    expect(parseShape("flat")).toBe("soft");
    expect(parseShape("crisp")).toBe("crisp");
    expect(parseShape("balanced")).toBe("balanced");
  });
});

describe("corners", () => {
  // #7947: on glass every control is round, on the phone and the web.
  it("rounds buttons and one-line fields fully, and keeps a group's corner inside its pane's", () => {
    expect(radius.button).toBe(radius.full);
    expect(radius.field).toBe(radius.full);
    expect(radius.group).toBeLessThanOrEqual(radius.pane);
    expect(radius.control).toBeLessThanOrEqual(radius.group);
  });

  // #7560: a composer that grows keeps one line's pill but stops its corner
  // at half that height, so a long draft is a rounded rectangle.
  it("rounds the composer's one line fully, and stops its corner there as it grows", () => {
    // Half of one line as web draws it: 48 inside, a 1px edge each side.
    expect(radius.composer).toBe((size.composer + 2) / 2);
  });

  // #7599: Send sits concentric with the composer, 6px in from its edge.
  it("gives Send the composer's corner less its inset, never under 4", () => {
    expect(radius.send).toBe(radius.composer - space[1.5]);
    expect(sendRadius(6)).toBe(4);
    expect(sendRadius(25)).toBe(19);
  });
});
