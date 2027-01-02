import { describe, expect, it } from "vitest";
import { joinBoxes } from "./geometry";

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
