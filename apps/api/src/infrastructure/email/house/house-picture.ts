import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { faceInitials, HOUSE_PICTURE } from '@repo/validation';
import {
  layoutHouse,
  type HouseInput,
  type HouseLayout,
  type HouseRoom,
} from '@repo/validation/house-layout';
import opentype from 'opentype.js';
import sharp from 'sharp';

/**
 * The house of rooms as a picture, for the bid email (Cutover 4.8, #6566;
 * `N-BidStates`, "The bid email"): the chapter as the bid page draws it at
 * rest, with your room waiting by the door, drawn on the server so it shows
 * in any mail app.
 *
 * Who lives where is `layoutHouse` from `@repo/validation`, the function web
 * and the phone draw with, so the email and the apps can't draw two houses.
 * The look is `HOUSE_PICTURE`, the `house` tokens' copy that
 * `packages/theme/src/email-look.spec.ts` holds equal to them. The picture
 * follows web's `apps/web/frapp/onboarding/house.tsx` at rest (`lit`).
 *
 * - Rooms carry initials only. No member's photo goes to someone outside
 *   the chapter.
 * - Letters are drawn as outlines from the app's own font file (Figtree,
 *   `packages/theme/fonts/`), not as text, so the picture needs no font on
 *   the server (the API's image has none) and comes out the same anywhere.
 * - The picture has its own dark background, so a mail app's dark mode
 *   can't wash the house into the page.
 */

const { geometry: G, colors: C } = HOUSE_PICTURE;

/** Around the house, inside the picture's background. */
const MARGIN = 20;

export type HousePicture = {
  png: Buffer;
  /** Its size in the email, in CSS pixels; the PNG is drawn at twice this. */
  width: number;
  height: number;
  /** Every room it draws besides yours, for its words ("46 rooms, and a room waiting for you"). */
  rooms: number;
};

export type HousePictureInput = {
  /** The house as the bid page draws it (`bidHouseInput`). */
  house: HouseInput;
  /**
   * The letters in the gable, best first (the chapter's short name, then
   * its initials): the first the font can draw. None drawable leaves the
   * gable plain.
   */
  marks: readonly string[];
  /** The chapter's colour as a solid fill and the colour on it; null for Frapp's gold. */
  accent: { primary: string; onPrimary: string } | null;
  /** The widest the picture may sit in the email, in CSS pixels. */
  maxWidth: number;
  /**
   * The tallest, in CSS pixels. A taller house is drawn smaller, and one too
   * tall even then is cut from the top, so the ground floor, the door and
   * your room stay, and the button under the picture stays near the top of
   * the email.
   */
  maxHeight: number;
};

/** The smallest the house is drawn before a tall one is cut instead. */
const MIN_SCALE = 0.6;

/** How far the cut top of a tall house fades into the background, in its units. */
const FADE = 48;

/**
 * The font file, found from this module's place in `apps/api`. `src/` and
 * `dist/` mirror each other, so the same climb reaches the repository's (or
 * the image's) root from either; `apps/api/Dockerfile` copies the file into
 * the image at the same place.
 */
const FONT_PATH = resolve(
  __dirname,
  '../../../../../../packages/theme/fonts/Figtree-Bold.ttf',
);

let font: opentype.Font | null = null;
function loadFont(): opentype.Font {
  if (!font) {
    const file = readFileSync(FONT_PATH);
    font = opentype.parse(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
    );
  }
  return font;
}

const n = (value: number) => Math.round(value * 100) / 100;

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/**
 * Whether the font has every letter of a line. One it lacks would draw as
 * an empty box (a Greek short name, a name in Cyrillic or Chinese), so such
 * a line is left out rather than drawn wrong.
 */
export function drawable(text: string): boolean {
  const typeface = loadFont();
  return Array.from(text).every(
    (char) => /\s/.test(char) || typeface.charToGlyphIndex(char) > 0,
  );
}

/** How wide a line of letters draws at a size. */
function measure(text: string, size: number): number {
  return loadFont().getAdvanceWidth(text, size);
}

/** A line cut to a width, with an ellipsis when it was cut. */
function fit(text: string, size: number, width: number): string {
  if (measure(text, size) <= width) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && measure(`${chars.join('')}…`, size) > width) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}…`;
}

/**
 * Letters as one outline. `x` is where they start, or their middle when
 * `centred`; `y` is the middle of a capital letter, so a line sits centred
 * on a room or a floor the way the apps centre it.
 */
function letters(
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  centred: boolean,
): string {
  if (!text || !drawable(text)) return '';
  const typeface = loadFont();
  const capHeight =
    ((typeface.tables.os2 as { sCapHeight?: number } | undefined)?.sCapHeight ??
      typeface.ascender * 0.7) *
    (size / typeface.unitsPerEm);
  const left = centred ? x - measure(text, size) / 2 : x;
  const d = typeface.getPath(text, left, y + capHeight / 2, size).toPathData(2);
  return d ? `<path d="${d}" fill="${attr(fill)}"/>` : '';
}

/** A rounded box with a 1px edge drawn inside it, as a CSS border is. */
function box(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
  stroke: string,
  dashed = false,
): string {
  return (
    `<rect x="${n(x + 0.5)}" y="${n(y + 0.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="${n(Math.max(0, radius - 0.5))}" ` +
    `fill="${attr(fill)}" stroke="${attr(stroke)}" stroke-width="1"` +
    (dashed ? ` stroke-dasharray="${G.dash} ${G.dash}"` : '') +
    `/>`
  );
}

function room(item: HouseRoom, accent: { primary: string }): string {
  const waiting = item.resident?.waiting === true;
  if (waiting) {
    return box(
      item.x,
      item.y,
      G.room,
      G.room,
      G.roomRadius,
      C.houseDark,
      C.houseBlueprint,
      true,
    );
  }
  if (item.kind === 'dark') {
    return box(
      item.x,
      item.y,
      G.room,
      G.room,
      G.roomRadius,
      C.houseDark,
      C.houseDarkEdge,
    );
  }
  if (item.kind === 'mine' && !item.resident) {
    return box(
      item.x,
      item.y,
      G.room,
      G.room,
      G.roomRadius,
      C.houseDark,
      accent.primary,
      true,
    );
  }
  const edge = item.kind === 'mine' ? accent.primary : C.houseLitEdge;
  const initials = faceInitials(item.resident?.name);
  const cx = item.x + G.room / 2;
  const cy = item.y + G.room / 2;
  return (
    box(item.x, item.y, G.room, G.room, G.roomRadius, 'url(#lit)', edge) +
    (initials && drawable(initials)
      ? `<circle cx="${n(cx)}" cy="${n(cy)}" r="${HOUSE_PICTURE.face / 2}" fill="${attr(C.fillActive)}"/>` +
        letters(initials, cx, cy, HOUSE_PICTURE.captionSize, C.textMuted, true)
      : '')
  );
}

/**
 * The house as SVG, in the house's own units, `scale` times larger, with
 * `cut` units taken off its top (faded into the background).
 */
export function houseSvg(
  layout: HouseLayout,
  marks: readonly string[],
  accent: { primary: string; onPrimary: string },
  scale: number,
  cut = 0,
): string {
  const width = layout.width + MARGIN * 2;
  const full = layout.height + MARGIN * 2;
  const height = full - cut;
  const mark = marks.find((each) => each && drawable(each)) ?? '';
  const { roof, body, door, chimney, gable } = layout;
  const doorPath =
    `M${n(door.x + 0.5)} ${n(door.y + door.height)}` +
    ` L${n(door.x + 0.5)} ${n(door.y + G.doorRadius)}` +
    ` Q${n(door.x + 0.5)} ${n(door.y + 0.5)} ${n(door.x + G.doorRadius)} ${n(door.y + 0.5)}` +
    ` L${n(door.x + door.width - G.doorRadius)} ${n(door.y + 0.5)}` +
    ` Q${n(door.x + door.width - 0.5)} ${n(door.y + 0.5)} ${n(door.x + door.width - 0.5)} ${n(door.y + G.doorRadius)}` +
    ` L${n(door.x + door.width - 0.5)} ${n(door.y + door.height)}`;
  // The mark's letters, smaller when the chapter's mark is long.
  const markSize = Math.min(
    HOUSE_PICTURE.bodySize,
    (HOUSE_PICTURE.bodySize * (gable.width - 8)) /
      Math.max(1, measure(mark, HOUSE_PICTURE.bodySize)),
  );
  const labels = layout.floors
    .filter((floor) => floor.label)
    .map((floor) =>
      letters(
        fit(floor.label!, HOUSE_PICTURE.captionSize, G.labelWidth),
        layout.labelX,
        floor.labelY,
        HOUSE_PICTURE.captionSize,
        floor.ground ? C.textMuted : C.textOff,
        false,
      ),
    );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width * scale)}" height="${n(height * scale)}" viewBox="0 ${n(cut)} ${width} ${n(height)}">` +
    `<defs>` +
    `<radialGradient id="lit"><stop offset="0" stop-color="${C.houseLitCore}"/><stop offset="1" stop-color="${C.houseLit}"/></radialGradient>` +
    `<linearGradient id="door" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.houseDoorTop}"/><stop offset="1" stop-color="${C.houseDoorBottom}"/></linearGradient>` +
    `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.ground}"/><stop offset="1" stop-color="${C.ground}" stop-opacity="0"/></linearGradient>` +
    `<radialGradient id="glow"><stop offset="0" stop-color="${attr(C.houseGlow)}"/><stop offset="1" stop-color="${C.ground}" stop-opacity="0"/></radialGradient>` +
    `</defs>` +
    `<rect width="${width}" height="${full}" fill="${C.ground}"/>` +
    `<g transform="translate(${MARGIN} ${MARGIN})">` +
    `<ellipse cx="${n(door.x + door.width / 2)}" cy="${n(body.y + body.height)}" rx="${n(body.width * 0.6)}" ry="${n(G.room * 2)}" fill="url(#glow)"/>` +
    `<path d="M${n(roof.left)} ${n(roof.eave)} L${n(roof.ridgeX)} ${n(roof.top + 0.5)} L${n(roof.right)} ${n(roof.eave)}Z" fill="${C.pane}" stroke="${attr(C.houseRoofEdge)}" stroke-width="1"/>` +
    `<path d="M${chimney.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L')}" fill="${C.pane}" stroke="${attr(C.houseRoofEdge)}" stroke-width="1"/>` +
    box(
      body.x,
      body.y,
      body.width,
      body.height,
      G.bodyRadius,
      C.pane,
      C.houseEdge,
    ) +
    `<path d="${doorPath}" fill="url(#door)" stroke="${attr(C.houseDoorEdge)}" stroke-width="1"/>` +
    `<rect x="${n(gable.x)}" y="${n(gable.y)}" width="${gable.width}" height="${gable.height}" rx="${HOUSE_PICTURE.tileRadius}" fill="${attr(accent.primary)}"/>` +
    letters(
      mark,
      gable.x + gable.width / 2,
      gable.y + gable.height / 2,
      markSize,
      accent.onPrimary,
      true,
    ) +
    layout.rooms.map((item) => room(item, accent)).join('') +
    labels.join('') +
    `</g>` +
    (cut > 0
      ? `<rect x="0" y="${n(cut)}" width="${width}" height="${FADE}" fill="url(#fade)"/>`
      : '') +
    `</svg>`
  );
}

/**
 * The picture, as a PNG at twice the size it sits at in the email so it is
 * sharp on a phone. Throws when it can't be drawn; the caller sends the
 * email without it.
 */
export async function drawHousePicture(
  input: HousePictureInput,
): Promise<HousePicture> {
  const layout = layoutHouse(input.house, G);
  const natural = layout.width + MARGIN * 2;
  const full = layout.height + MARGIN * 2;
  // The whole house, scaled to fit both ways, as the board's frame draws it;
  // past MIN_SCALE its letters would be too small to read, so a house that
  // tall keeps that scale and is cut from the top instead.
  const scale = Math.max(
    Math.min(1, input.maxWidth / natural, input.maxHeight / full),
    Math.min(MIN_SCALE, input.maxWidth / natural),
  );
  const cut = Math.max(0, full - input.maxHeight / scale);
  const width = natural * scale;
  const height = Math.round((full - cut) * scale);
  const accent = input.accent ?? {
    primary: C.accentPrimary,
    onPrimary: C.accentOnPrimary,
  };
  const svg = houseSvg(layout, input.marks, accent, scale * 2, cut);
  const png = await sharp(Buffer.from(svg))
    .png({ compressionLevel: 9 })
    .toBuffer();
  const seats = layout.rooms.filter(
    (item) => item.kind === 'mine' && !item.resident,
  ).length;
  return {
    png,
    width: Math.round(width),
    height,
    rooms: layout.total - seats,
  };
}
