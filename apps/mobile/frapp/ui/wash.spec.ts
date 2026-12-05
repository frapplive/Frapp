import { wash } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import { gradientLine } from "./wash";

/** The line's angle, CSS's way: 0 points up, 90 points right. */
function cssAngle(line: ReturnType<typeof gradientLine>): number {
  const degrees =
    (Math.atan2(line.x2 - line.x1, -(line.y2 - line.y1)) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** Where a point falls along the line, 0 at its start and 1 at its end. */
function along(
  line: ReturnType<typeof gradientLine>,
  x: number,
  y: number,
): number {
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  return ((x - line.x1) * dx + (y - line.y1) * dy) / (dx * dx + dy * dy);
}

// The phone's wash reads `wash.angle` at every screen shape, as web's CSS
// gradient does (#6685); it used to be typed in fractions of the box, which
// came out near 118 degrees on one width and drifted with the screen's shape.
describe("the phone wash's gradient", () => {
  const shapes = [
    { name: "a narrow phone", width: 320 },
    { name: "a large phone", width: 440 },
    { name: "a tablet", width: 1024 },
  ];

  for (const { name, width } of shapes) {
    it(`runs at the token's angle on ${name}`, () => {
      const line = gradientLine(wash.angle, width, wash.heightPhone);
      expect(cssAngle(line)).toBeCloseTo(wash.angle, 6);
    });

    it(`starts and ends on the corners, as CSS's does, on ${name}`, () => {
      const height = wash.heightPhone;
      const line = gradientLine(wash.angle, width, height);
      // At 120 degrees the line runs from the top left towards the bottom
      // right: those two corners are its first and last stops.
      expect(along(line, 0, 0)).toBeCloseTo(0, 6);
      expect(along(line, width, height)).toBeCloseTo(1, 6);
      // The other two corners fall inside it.
      for (const [x, y] of [
        [width, 0],
        [0, height],
      ] as const) {
        const at = along(line, x, y);
        expect(at).toBeGreaterThan(0);
        expect(at).toBeLessThan(1);
      }
    });
  }

  it("draws the two blobs its board draws (R10Phones)", () => {
    expect(wash.blobsPhone.map((drawn) => wash.blobs[drawn.blob].color)).toEqual(
      ["#4b3b86", "#23636e"],
    );
  });
});
