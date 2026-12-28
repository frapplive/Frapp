import { space } from "@repo/theme/tokens";
import { expect, it } from "vitest";
import { besidePosition } from "./popover.model";

it("stands the bubble under its pill, lined up with the pill's end, and over it when there is no room under", () => {
  const frame = { width: 390, height: 844 };
  const inset = { top: 54, bottom: 42, side: 16 };
  const bubble = { width: 320, height: 220 };
  // A time pill at the right of the Starts row.
  const pill = { x: 260, y: 400, width: 110, height: 26 };
  expect(besidePosition(pill, bubble, frame, inset)).toEqual({
    left: 50,
    top: 400 + 26 + space[2],
  });
  // Near the foot of the screen: over the pill instead.
  const low = { ...pill, y: 700 };
  expect(besidePosition(low, bubble, frame, inset)).toEqual({
    left: 50,
    top: 700 - space[2] - 220,
  });
  // A pill at the left edge never pushes the bubble off the screen.
  const leftPill = { x: 16, y: 400, width: 80, height: 26 };
  expect(besidePosition(leftPill, bubble, frame, inset).left).toBe(16);
  // A header's title has its panel centred under it.
  const title = { x: 95, y: 60, width: 200, height: 44 };
  expect(besidePosition(title, bubble, frame, inset, "middle").left).toBe(35);
});
