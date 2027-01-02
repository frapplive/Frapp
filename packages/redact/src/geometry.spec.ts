import { describe, expect, it } from "vitest";
import { dragBox, joinBoxes } from "./geometry";

describe("joinBoxes", () => {
  const name = { x: 10, y: 10, width: 50, height: 10 };
  const grade = { x: 300, y: 10, width: 20, height: 10 };

  it("adds a box that stands alone", () => {
    expect(joinBoxes([name], [grade])).toEqual([name, grade]);
  });

  it("makes one of a name that was found twice", () => {
    const again = { x: 20, y: 5, width: 60, height: 12 };
    expect(joinBoxes([name, grade], [again])).toEqual([
      grade,
      { x: 10, y: 5, width: 70, height: 15 },
    ]);
  });

  it("leaves the boxes it was given as they were", () => {
    const boxes = [{ ...name }];
    joinBoxes(boxes, [{ ...name, width: 90 }]);
    expect(boxes).toEqual([name]);
  });
});

describe("dragBox", () => {
  const page = { width: 600, height: 800 };
  const name = { x: 100, y: 40, width: 80, height: 16 };
  const drag = (
    [fromX, fromY]: [number, number],
    [toX, toY]: [number, number],
    { boxes = [name], swipe = false } = {},
  ) =>
    dragBox(
      boxes,
      [
        { x: fromX, y: fromY },
        { x: toX, y: toY },
      ],
      page,
      swipe,
    );

  it("covers what it passes over, whichever way it went", () => {
    expect(drag([300, 220], [200, 200])).toEqual({
      box: { x: 200, y: 200, width: 100, height: 20 },
      rest: [name],
    });
  });

  it("covers a line's height when a finger went straight along it", () => {
    expect(drag([200, 200], [300, 200], { swipe: true })?.box).toEqual({
      x: 200,
      y: 192,
      width: 100,
      height: 16,
    });
  });

  it("moves the box it starts on, as far as the page's edge", () => {
    expect(drag([110, 50], [130, 45])).toEqual({
      box: { ...name, x: 120, y: 35 },
      rest: [],
    });
    expect(drag([110, 50], [900, -90])?.box).toEqual({
      ...name,
      x: 520,
      y: 0,
    });
  });

  it("is nothing when it hardly moved", () => {
    expect(drag([300, 300], [301, 301])).toBeNull();
  });
});
