/**
 * The unread marks the shell draws itself (#4842).
 *
 * Windows has no badge count: a window gets one small overlay picture in the
 * corner of its taskbar button. Frapp draws a speech bubble there, at the
 * dog's mouth where Windows puts the corner top right: cream with three dots
 * while a channel has new messages, gold with the count (1 to 9, then "9+")
 * while something addresses the member. Paul, 2026-11-30, on the red disc it
 * replaced: "I'm not a huge fan of the GIANT red dot here. I'd like some
 * indicator of new messages and another one for mentions (like discord).
 * Maybe more muted tho? Yellow? ... maybe something to do with the dog
 * itself?"; he picked the bubble from four drawn directions. The overlay's
 * description, which a screen reader reads, says which it is.
 *
 * A closed window has no taskbar button, so the tray icon wears a dot in the
 * same two colours (`withUnreadDot`). The pictures are built here rather
 * than shipped as files, so they can't go missing from a package.
 */
import { crc32, deflateSync } from "node:zlib";

/** Windows scales the overlay to 16px; 32 keeps it sharp at 200%. */
const SIZE = 32;

type Colour = { r: number; g: number; b: number };
/** The dog's gold, from the app icon. */
const GOLD: Colour = { r: 0xdd, g: 0xb8, b: 0x44 };
const CREAM: Colour = { r: 0xf4, g: 0xea, b: 0xcd };
/** The icon's own ground: the ink on a bubble, and the line around it. */
const INK: Colour = { r: 0x1b, g: 0x1b, b: 0x1b };

/**
 * What the icon says: nothing, that a channel has new messages, or how many
 * things address the member (mentions, direct messages, other notices).
 */
export type UnreadMark = { kind: "none" } | { kind: "messages" } | { kind: "addressed"; count: number };

/** The count wins: a mention says more than "something is new". */
export function unreadMark(count: number, unreadMessages: boolean): UnreadMark {
  if (count > 0) return { kind: "addressed", count };
  return unreadMessages ? { kind: "messages" } : { kind: "none" };
}

/** What the overlay says to a screen reader, or `null` when there is no mark. */
export function markDescription(mark: UnreadMark): string | null {
  if (mark.kind === "none") return null;
  if (mark.kind === "messages") return "New messages";
  return mark.count === 1 ? "1 unread notification" : `${mark.count} unread notifications`;
}

/**
 * What the bubble says: the count to 9, then "9+". Windows draws the overlay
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

/** The bubble's body, in overlay pixels: a rounded box above its tail. */
const BODY = { left: 1.5, top: 2.5, right: 30.5, bottom: 22.5, radius: 7 };
/** The tail, pointing down and left at the dog's mouth. */
const TAIL: [number, number][] = [
  [7, 20],
  [16, 22.5],
  [4.5, 30],
];

function inBody(x: number, y: number, grow: number): boolean {
  const radius = BODY.radius + grow;
  const nearX = Math.max(BODY.left + BODY.radius, Math.min(x, BODY.right - BODY.radius));
  const nearY = Math.max(BODY.top + BODY.radius, Math.min(y, BODY.bottom - BODY.radius));
  return Math.hypot(x - nearX, y - nearY) <= radius;
}

function inTail(x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = TAIL[i]!;
    const [bx, by] = TAIL[(i + 1) % 3]!;
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross !== 0) {
      if (sign !== 0 && Math.sign(cross) !== sign) return false;
      sign = Math.sign(cross);
    }
  }
  return true;
}

/** Whether the bubble covers this point; `grow` widens it for the line around it. */
function inBubble(x: number, y: number, grow: number): boolean {
  if (inBody(x, y, grow)) return true;
  if (grow === 0) return inTail(x, y);
  // The tail's line: any point within `grow` of the tail, sampled.
  for (const [dx, dy] of [
    [grow, 0],
    [-grow, 0],
    [0, grow],
    [0, -grow],
  ] as const) {
    if (inTail(x + dx, y + dy)) return true;
  }
  return false;
}

/** Whether the label's ink covers this point of the bubble's body. */
function inkedLabel(label: string, x: number, y: number): boolean {
  const cell = label.length === 1 ? 3 : 2.5;
  const columns = label.length * 3 + (label.length - 1);
  const left = (BODY.left + BODY.right - columns * cell) / 2;
  const top = (BODY.top + BODY.bottom - 5 * cell) / 2;
  const column = Math.floor((x - left) / cell);
  const row = Math.floor((y - top) / cell);
  if (x < left || column >= columns || y < top || row >= 5) return false;
  // Every fourth column is the gap between glyphs.
  if (column % 4 === 3) return false;
  return GLYPHS[label[Math.floor(column / 4)] ?? ""]?.[row]?.[column % 4] === "#";
}

/** Three dots across the bubble: someone is talking. */
function inkedDots(x: number, y: number): boolean {
  const middle = (BODY.top + BODY.bottom) / 2;
  return [9, 16, 23].some((centre) => Math.hypot(x - centre, y - middle) <= 2.1);
}

/** Each pixel is sampled this many times a side, so edges aren't stepped. */
const SAMPLES = 4;

/**
 * The mark as PNG bytes on a clear ground, or `null` for no mark: the bubble
 * in its colour, its ink, and a thin dark line around it so it reads on a
 * light taskbar as well as a dark one.
 */
export function markPng(mark: UnreadMark): Buffer | null {
  if (mark.kind === "none") return null;
  const fill = mark.kind === "messages" ? CREAM : GOLD;
  const label = mark.kind === "addressed" ? badgeLabel(mark.count) : null;
  // Each row is a filter byte (0: none) and then RGBA per pixel.
  const rows = Buffer.alloc(SIZE * (1 + SIZE * 4));
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const px = x + (sx + 0.5) / SAMPLES;
          const py = y + (sy + 0.5) / SAMPLES;
          let colour: Colour | null = null;
          if (inBubble(px, py, 0)) {
            const ink = label === null ? inkedDots(px, py) : inkedLabel(label, px, py);
            colour = ink ? INK : fill;
          } else if (inBubble(px, py, 1.2)) {
            colour = INK;
          }
          if (colour === null) continue;
          red += colour.r;
          green += colour.g;
          blue += colour.b;
          covered++;
        }
      }
      if (covered === 0) continue;
      const at = y * (1 + SIZE * 4) + 1 + x * 4;
      rows[at] = Math.round(red / covered);
      rows[at + 1] = Math.round(green / covered);
      rows[at + 2] = Math.round(blue / covered);
      rows[at + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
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
 * gives them on Windows and Linux: blue, green, red, alpha) with a dot in its
 * bottom right corner, ringed clear so it reads on any icon: cream for new
 * messages, gold for what addresses the member. At 16px a bubble is a smudge,
 * so the tray keeps to the colours.
 */
export function withUnreadDot(bitmap: Buffer, size: number, kind: "messages" | "addressed"): Buffer {
  const DOT = kind === "messages" ? CREAM : GOLD;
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
