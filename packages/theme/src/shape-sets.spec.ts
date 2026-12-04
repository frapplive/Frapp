import { describe, expect, it } from "vitest";
import {
  parseShapeChoice,
  radius,
  SHAPE_SET_ORDER,
  shapeOverrides,
  shapeSets,
  size,
  TODAY_SHAPE,
} from "./tokens";

// The preview's corners-and-spacing sets (#6720). Deleted with them once
// Paul picks one and it is written into `radius` and `size`.
describe("the preview's shape sets", () => {
  it("starts from today's tokens, unchanged", () => {
    for (const [key, value] of Object.entries(shapeSets.today.radius)) {
      expect(value).toBe(radius[key as keyof typeof radius]);
    }
    for (const [key, value] of Object.entries(shapeSets.today.size)) {
      expect(value).toBe(size[key as keyof typeof size]);
    }
    expect(radius.button).toBe(radius.full);
    expect(radius.field).toBe(radius.full);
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

  it("gives buttons and fields round ends, or the set's control corner", () => {
    expect(
      shapeOverrides({ set: "tighter", roundControls: true }).radius,
    ).toMatchObject({
      button: radius.full,
      field: radius.full,
      pane: 14,
    });
    expect(
      shapeOverrides({ set: "tighter", roundControls: false }).radius,
    ).toMatchObject({
      button: 8,
      field: 8,
    });
    expect(shapeOverrides(TODAY_SHAPE).size).toEqual(shapeSets.today.size);
  });

  it("reads anything unreadable back as today's", () => {
    expect(parseShapeChoice(null)).toEqual(TODAY_SHAPE);
    expect(parseShapeChoice("not json")).toEqual(TODAY_SHAPE);
    expect(parseShapeChoice('"tighter"')).toEqual(TODAY_SHAPE);
    expect(parseShapeChoice('{"set":"bubbly"}')).toEqual(TODAY_SHAPE);
    expect(parseShapeChoice('{"set":"flat","roundControls":false}')).toEqual({
      set: "flat",
      roundControls: false,
    });
  });
});
