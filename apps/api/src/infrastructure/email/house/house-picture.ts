import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EMAIL_ACCENT, EMAIL_DARK } from '@repo/validation';
import {
  drawHouse,
  HOUSE_PLACES,
  HOUSE_SIZE,
  houseSvg,
  type HouseCounts,
} from '@repo/validation/house';
import opentype from 'opentype.js';
import sharp from 'sharp';

/**
 * The chapter house as a picture, for the bid email (Cutover 4.8, #6566;
 * `N-BidStates`, "The bid email"): the house the bid page draws, at rest,
 * with your window waiting beside the door, drawn on the server so it shows
 * in any mail app.
 *
 * The drawing is `drawHouse` from `@repo/validation`, which web and the
 * phone paint too; this sets the chapter's mark on it and makes it a PNG.
 *
 * - The mark's letters are drawn as outlines from the app's own font file
 *   (Figtree, `packages/theme/fonts/`), not as text, so the picture needs no
 *   font on the server (the API's image has none) and comes out the same
 *   anywhere.
 * - The picture has its own dark background, so a mail app's dark mode
 *   can't wash the house into the page.
 */

/** Around the house, inside the picture's background, in its own units. */
const MARGIN = 20;

export type HousePicture = {
  png: Buffer;
  /** Its size in the email, in CSS pixels; the PNG is drawn at twice this. */
  width: number;
  height: number;
};

export type HousePictureInput = {
  /** Who is home, as the bid page counts them (`bidHouseCounts`). */
  counts: HouseCounts;
  /**
   * The letters over the door, best first (the chapter's short name, then
   * its initials): the first the font can draw. None drawable leaves the
   * mark plain.
   */
  marks: readonly string[];
  /** The chapter's colour as a solid fill and the colour on it; null for Frapp's gold. */
  accent: { primary: string; onPrimary: string } | null;
  /** The widest the picture may sit in the email, in CSS pixels. */
  maxWidth: number;
  /** The tallest, in CSS pixels. */
  maxHeight: number;
};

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

/** The mark's letters as one outline, centred in its circle. */
function markLetters(marks: readonly string[], fill: string): string {
  const mark = marks.find((each) => each && drawable(each));
  if (!mark) return '';
  const { x, y, width, height } = HOUSE_PLACES.mark;
  // Smaller when the chapter's mark is long.
  const size = Math.min(
    height * 0.46,
    (height * 0.46 * width * 0.8) / measure(mark, height * 0.46),
  );
  const typeface = loadFont();
  const capHeight =
    ((typeface.tables.os2 as { sCapHeight?: number } | undefined)?.sCapHeight ??
      typeface.ascender * 0.7) *
    (size / typeface.unitsPerEm);
  const d = typeface
    .getPath(
      mark,
      x + (width - measure(mark, size)) / 2,
      y + (height + capHeight) / 2,
      size,
    )
    .toPathData(2);
  return `<path d="${d}" fill="${fill.replace(/[&"<]/g, '')}"/>`;
}

/** The picture as SVG, `width` pixels wide. */
export function housePictureSvg(
  {
    counts,
    marks,
    accent,
  }: Pick<HousePictureInput, 'counts' | 'marks' | 'accent'>,
  width: number,
): string {
  const { primary, onPrimary } = accent ?? EMAIL_ACCENT;
  return houseSvg(drawHouse('lit', counts), primary, {
    width,
    margin: MARGIN,
    ground: EMAIL_DARK.ground,
    over: markLetters(marks, onPrimary),
  });
}

/**
 * The picture, as a PNG at twice the size it sits at in the email so it is
 * sharp on a phone. Throws when it can't be drawn; the caller sends the
 * email without it.
 */
export async function drawHousePicture(
  input: HousePictureInput,
): Promise<HousePicture> {
  const natural = {
    width: HOUSE_SIZE.width + MARGIN * 2,
    height: HOUSE_SIZE.height + MARGIN * 2,
  };
  const scale = Math.min(
    input.maxWidth / natural.width,
    input.maxHeight / natural.height,
  );
  const width = Math.round(natural.width * scale);
  const png = await sharp(Buffer.from(housePictureSvg(input, width * 2)))
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, width, height: Math.round(natural.height * scale) };
}
