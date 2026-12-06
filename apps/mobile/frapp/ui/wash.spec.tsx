import { wash } from "@repo/theme/tokens";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { gradientLine, Wash } from "./wash";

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

  it("is drawn along that line, in the box's own points, with the board's two blobs", () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<Wash />);
    });
    const width = 390;
    act(() => {
      tree.root
        .findByProps({ testID: "wash" })
        .props.onLayout({
          nativeEvent: { layout: { width, height: wash.heightPhone } },
        });
    });
    const base = tree.root.find(
      (node) =>
        (node.type as unknown) === "LinearGradient" &&
        node.props.id === "frapp-wash-base",
    );
    expect(base.props.gradientUnits).toBe("userSpaceOnUse");
    const line = gradientLine(wash.angle, width, wash.heightPhone);
    expect([
      base.props.x1,
      base.props.y1,
      base.props.x2,
      base.props.y2,
    ]).toEqual([line.x1, line.y1, line.x2, line.y2]);
    // R10Phones draws two: the left purple and the right teal, at 0.9 and 0.6.
    const blobs = tree.root.findAll(
      (node) => (node.type as unknown) === "RadialGradient",
    );
    expect(
      blobs.map((blob) => {
        const [start] = blob.findAll(
          (node) => (node.type as unknown) === "Stop",
        );
        return [start!.props.stopColor, start!.props.stopOpacity];
      }),
    ).toEqual([
      ["#4b3b86", 0.9],
      ["#23636e", 0.6],
    ]);
  });
});
