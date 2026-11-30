/**
 * The Windows unread marks (#4842).
 *
 * macOS and Linux draw a count on the icon themselves (`app.setBadgeCount`).
 * Windows has no count: a window gets one small overlay picture in the corner
 * of its taskbar button. Frapp draws the count there on a red disc, as
 * Discord does (Paul, 2026-11-30: "the badges are more important than the
 * notifications themselves. most people turn off notifications on desktop";
 * until then it was a bare dot), and says the number in the overlay's
 * description, which a screen reader reads. A closed window has no taskbar
 * button, so the tray icon wears a red dot while anything is unread
 * (`withUnreadDot`). The pictures are built here rather than shipped as
 * files, so they can't go missing from a package.
 */
import { crc32, deflateSync } from "node:zlib";

/** Windows scales the overlay to 16px; 32 keeps it sharp at 200%. */
const SIZE = 32;
/** The red of the app's own unread counts: `--mention` in `packages/theme/src/signet.css`. */
const DOT = { r: 0xe5, g: 0x48, b: 0x4d };

/** What the overlay says to a screen reader, or `null` when there is no mark. */
export function badgeDescription(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 unread notification" : `${count} unread notifications`;
}

/**
 * What the disc says: the count to 9, then "9+". Windows draws the overlay
 * 16px wide, where two full digits stop being readable.
 */
export function badgeLabel(count: number): string {
  return count > 9 ? "9+" : String(Math.max(1, Math.floor(count)));
}

/** Each glyph is 3 wide and 5 tall, a row per string, `#` for ink. */
const GLYPHS: Record<string, string[]> = {
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["###", "..#", "###", "#..", "###"],
  "3": ["###", "..#", "###", "..#", "###"],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "###", "..#", "###"],
  "6": ["###", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", "..#", ".#.", ".#."],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "###"],
  "+": ["...", ".#.", "###", ".#.", "..."],
};

/** Whether the label's ink covers this pixel of the overlay. */
function inked(label: string, x: number, y: number): boolean {
  // One glyph fills more of the disc than two side by side.
  const cell = label.length === 1 ? 4 : 3;
  const columns = label.length * 3 + (label.length - 1);
  const left = Math.round((SIZE - columns * cell) / 2);
  const top = Math.round((SIZE - 5 * cell) / 2);
  const column = Math.floor((x - left) / cell);
  const row = Math.floor((y - top) / cell);
  if (column < 0 || column >= columns || row < 0 || row >= 5) return false;
  // Every fourth column is the gap between glyphs.
  if (column % 4 === 3) return false;
  return GLYPHS[label[Math.floor(column / 4)] ?? ""]?.[row]?.[column % 4] === "#";
}

/** The count in white on a red disc, on a clear ground, as PNG bytes. */
export function badgeCountPng(count: number): Buffer {
  const label = badgeLabel(count);
  const centre = (SIZE - 1) / 2;
  const radius = SIZE / 2;
  // Each row is a filter byte (0: none) and then RGBA per pixel.
  const rows = Buffer.alloc(SIZE * (1 + SIZE * 4));
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const distance = Math.hypot(x - centre, y - centre);
      // One pixel of falloff, so the edge isn't stepped.
      const alpha = Math.max(0, Math.min(1, radius + 0.5 - distance));
      const ink = inked(label, x, y);
      const at = y * (1 + SIZE * 4) + 1 + x * 4;
      rows[at] = ink ? 0xff : DOT.r;
      rows[at + 1] = ink ? 0xff : DOT.g;
      rows[at + 2] = ink ? 0xff : DOT.b;
      rows[at + 3] = Math.round(alpha * 255);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * A copy of a square icon's pixels (four bytes each, as `nativeImage.toBitmap`
 * gives them on Windows and Linux: blue, green, red, alpha) with the unread
 * dot in its bottom right corner, ringed clear so it reads on any icon.
 */
export function withUnreadDot(bitmap: Buffer, size: number): Buffer {
  const out = Buffer.from(bitmap);
  const radius = size * 0.22;
  const centre = size - radius - 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x - centre, y - centre);
      const at = (y * size + x) * 4;
      if (at + 3 >= out.length) continue;
      if (distance <= radius) {
        out[at] = DOT.b;
        out[at + 1] = DOT.g;
        out[at + 2] = DOT.r;
        out[at + 3] = 0xff;
      } else if (distance <= radius + size / 16) {
        out[at + 3] = 0;
      }
    }
  }
  return out;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, checksum]);
}
