// What the phone picture check counts as a changed screen (#8381, #8446).
// Synthetic pictures only: this job runs with no `npm ci`, so no PNG library.
import assert from "node:assert/strict";
import { test } from "node:test";

import { CURSOR_TALL, CURSOR_WIDE, difference, sameScreen } from "../../phone-pictures/difference.mjs";

const WIDE = 60;
const TALL = 120;
/** A picture of one flat colour, with `paint(x, y)` returning the pixels that differ. */
function picture(paint = () => null, base = [28, 28, 30, 255]) {
  const data = Buffer.alloc(WIDE * TALL * 4);
  for (let y = 0; y < TALL; y += 1) {
    for (let x = 0; x < WIDE; x += 1) {
      const [r, g, b, a] = paint(x, y) ?? base;
      data.set([r, g, b, a], (y * WIDE + x) * 4);
    }
  }
  return { width: WIDE, height: TALL, data };
}
const approved = picture();
const CURSOR_BLUE = [10, 132, 255, 255];

test("the same picture is the same screen", () => {
  assert.equal(difference(approved, picture()).changed, 0);
  assert.equal(sameScreen(approved, picture()), true);
});

test("a blurred bar drawn the simulator's other way is the same screen (#8446)", () => {
  // Two bars the full width of the screen, every pixel off by 1 or 2 levels:
  // what the failed runs' pictures measured. The numbers are written out so
  // that a wider limit fails the next test.
  const bars = picture((x, y) => {
    if (y < 20) return [28 + 2, 28 - 1, 30 + 1, 255];
    if (y >= 100) return [28 - 2, 28 + 2, 30 - 2, 255];
    return null;
  });
  assert.equal(difference(approved, bars).changed, 0);
  assert.equal(sameScreen(approved, bars), true);
});

test("one pixel 3 levels off on one channel is a changed screen", () => {
  for (const channel of [0, 1, 2, 3]) {
    const off = [28, 28, 30, 255];
    off[channel] -= 3;
    const one = picture((x, y) => (x === 30 && y === 60 ? off : null));
    assert.equal(difference(approved, one).changed, 1, `channel ${channel}`);
    assert.equal(sameScreen(approved, one), false, `channel ${channel}`);
  }
});

test("a bar that changed colour is a changed screen, and every pixel of it is counted", () => {
  const recoloured = picture((x, y) => (y < 20 ? [44, 44, 46, 255] : null));
  const d = difference(approved, recoloured);
  assert.equal(d.changed, WIDE * 20);
  assert.equal(sameScreen(approved, recoloured), false);
  // The marked picture: red where it changed, the approved picture dimmed elsewhere.
  assert.deepEqual([...d.marked.data.subarray(0, 4)], [255, 0, 0, 255]);
  const below = (20 * WIDE + 0) * 4;
  assert.deepEqual([...d.marked.data.subarray(below, below + 4)], [28 >> 2, 28 >> 2, 30 >> 2, 255]);
});

test("a difference that is only the text cursor is the same screen", () => {
  const cursor = picture((x, y) => (x >= 20 && x < 20 + 4 && y >= 40 && y < 40 + CURSOR_TALL - 4 ? CURSOR_BLUE : null));
  const d = difference(approved, cursor);
  assert.ok(d.changed > 0);
  assert.equal(d.cursorOnly, true);
  assert.equal(sameScreen(approved, cursor), true);
});

test("the cursor over a bar drawn the other way is still the same screen", () => {
  const both = picture((x, y) => {
    if (x >= 20 && x < 24 && y >= 40 && y < 80) return CURSOR_BLUE;
    if (y >= 100) return [28 + 1, 28 + 2, 30 + 1, 255];
    return null;
  });
  assert.equal(sameScreen(approved, both), true);
});

test("a strip wider or taller than the cursor, or not blue, is a changed screen", () => {
  const wide = picture((x, y) => (x >= 20 && x < 20 + CURSOR_WIDE + 1 && y >= 40 && y < 60 ? CURSOR_BLUE : null));
  const tall = picture((x, y) => (x >= 20 && x < 24 && y >= 40 && y < 40 + CURSOR_TALL + 1 ? CURSOR_BLUE : null));
  const grey = picture((x, y) => (x >= 20 && x < 24 && y >= 40 && y < 60 ? [142, 142, 147, 255] : null));
  for (const [name, take] of Object.entries({ wide, tall, grey })) {
    assert.equal(sameScreen(approved, take), false, name);
  }
});

test("a picture of another size is a changed screen", () => {
  const other = { width: WIDE, height: TALL - 1, data: approved.data.subarray(0, WIDE * (TALL - 1) * 4) };
  const d = difference(approved, other);
  assert.equal(d.changed, Infinity);
  assert.equal(d.marked, null);
  assert.equal(sameScreen(approved, other), false);
});
