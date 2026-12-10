import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHAPE,
  parseShape,
  radius,
  SHAPE_SET_ORDER,
  sendRadius,
  shapeOverrides,
  shapeSets,
  size,
  space,
} from "./tokens";

// Corners and spacing, a member's own setting (#6720).
describe("the corners-and-spacing sets", () => {
  it("has Soft as the tokens, unchanged, and as what a member starts with", () => {
    expect(DEFAULT_SHAPE).toBe("soft");
    for (const [key, value] of Object.entries(shapeSets.soft.radius)) {
      expect(value).toBe(radius[key as keyof typeof radius]);
    }
    for (const [key, value] of Object.entries(shapeSets.soft.size)) {
      expect(value).toBe(size[key as keyof typeof size]);
    }
  });

  it("holds each set's values", () => {
    expect(shapeSets.balanced).toEqual({
      radius: {
        pane: 14,
        group: 10,
        control: 8,
        tile: 8,
        chip: 6,
        mark: 4,
        sheet: 24,
        button: 8,
        field: 8,
        composer: 8,
        send: 4,
      },
      size: { windowInset: 8, paneGap: 8, panePad: 24, screenInset: 12 },
    });
    expect(shapeSets.crisp).toEqual({
      radius: {
        pane: 10,
        group: 8,
        control: 6,
        tile: 6,
        chip: 4,
        mark: 3,
        sheet: 18,
        button: 6,
        field: 6,
        composer: 6,
        send: 4,
      },
      size: { windowInset: 6, paneGap: 6, panePad: 20, screenInset: 10 },
    });
  });

  it("gets tighter, never looser, from one set to the next", () => {
    for (let index = 1; index < SHAPE_SET_ORDER.length; index += 1) {
      const looser = shapeSets[SHAPE_SET_ORDER[index - 1]!];
      const tighter = shapeSets[SHAPE_SET_ORDER[index]!];
      for (const key of Object.keys(
        looser.radius,
      ) as (keyof typeof looser.radius)[]) {
        expect(tighter.radius[key]).toBeLessThanOrEqual(looser.radius[key]);
      }
      for (const key of Object.keys(
        looser.size,
      ) as (keyof typeof looser.size)[]) {
        expect(tighter.size[key]).toBeLessThan(looser.size[key]);
      }
    }
  });

  it("keeps a group's corner inside its pane's, and a control's inside its group's", () => {
    for (const set of SHAPE_SET_ORDER) {
      const { pane, group, control } = shapeSets[set].radius;
      expect(group).toBeLessThanOrEqual(pane);
      expect(control).toBeLessThanOrEqual(group);
    }
  });

  // #7573: Paul squared the pills app-wide, so no set draws a button or a
  // search field with round ends any more.
  it("gives buttons and fields the set's control corner in every set", () => {
    for (const set of SHAPE_SET_ORDER) {
      const { button, field, control } = shapeOverrides(set).radius;
      expect(button).toBe(control);
      expect(field).toBe(control);
    }
  });

  // #7560: a composer that grows keeps one line's pill but stops its corner
  // at half that height, so a long draft is a rounded rectangle.
  it("rounds the composer's one line fully, and stops its corner there as it grows", () => {
    // Half of one line as web draws it: 48 inside, a 1px edge each side.
    expect(radius.composer).toBe((size.composer + 2) / 2);
    expect(shapeOverrides("soft").radius.composer).toBe(25);
    for (const set of ["balanced", "crisp"] as const) {
      const { composer, control } = shapeOverrides(set).radius;
      expect(composer).toBe(control);
    }
  });

  // #7599: Send sits concentric with the composer, 6px in from its edge.
  it("gives Send the composer's corner less its inset, never under 4", () => {
    expect(radius.send).toBe(radius.composer - space[1.5]);
    expect(shapeOverrides("soft").radius.send).toBe(radius.send);
    for (const set of SHAPE_SET_ORDER) {
      const { composer, send } = shapeOverrides(set).radius;
      expect(send).toBe(Math.max(4, composer - space[1.5]));
    }
    expect(sendRadius(6)).toBe(4);
    expect(sendRadius(25)).toBe(19);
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
