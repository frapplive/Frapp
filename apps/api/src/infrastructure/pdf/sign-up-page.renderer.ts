import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import fontkit from '@pdf-lib/fontkit';
import { drawQr, type QrDrawing } from '@repo/formatting/qr';
import {
  appendBezierCurve,
  clip,
  closePath,
  endPath,
  lineTo,
  moveTo,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSpacing,
  type PDFFont,
  type PDFImage,
  type PDFOperator,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import type {
  ISignUpPageRenderer,
  SignUpPage,
} from '#domain/adapters/pdf.interface';
import { embedLogo } from './embed-logo';

/** US Letter, in points. */
const PAGE = { width: 612, height: 792 };
/** Half an inch, past what an office printer leaves blank. */
const MARGIN = 36;
const WIDTH = PAGE.width - MARGIN * 2;

/** The name's sizes, largest first, and how many lines it may take at each. */
const NAME_SIZES = [
  { size: 63, lines: 1 },
  { size: 52, lines: 1 },
  { size: 48, lines: 1 },
  { size: 40, lines: 3 },
  { size: 28, lines: 4 },
] as const;
const NAME_LEADING = 1.04;
/** Large letters sit a little closer, as a share of their size. */
const TIGHT = -0.02;
const SCHOOL = { size: 20, leading: 1.25, above: 8, lines: 2 };

const BAND = { radius: 23, x: 32, y: 27 };
/** The code, as large as the page leaves room for. */
const CODE_MAX = 425;
const GAP = 22;
const LINE = { size: 33, leading: 1.1 };
const LINK = { size: 16.5, above: 5, leading: 1.25 };
const PLACE = { size: 9 };

/** The mark in the code: its white edge in squares, its corner and letters as shares. */
const MARK = { edge: 0.8, radius: 0.24, letters: 0.42, inset: 0.12 };

const INK = rgb(0.09, 0.082, 0.11);
const LINK_INK = rgb(0.294, 0.278, 0.329);
const PLACE_INK = rgb(0.43, 0.41, 0.463);

/** Where the baseline falls in a line's box, for Figtree: its capitals centered. */
const baseline = (box: number, size: number) => box / 2 + size * 0.35;

/** The fonts beside this file; `nest build` copies them (`nest-cli.json`). */
const font = (name: string) =>
  readFileSync(join(__dirname, 'fonts', `${name}.ttf`));

/** `#RRGGBB`, as every stored palette writes a color. */
function paint(hex: string): RGB {
  const at = (from: number) => parseInt(hex.slice(from, from + 2), 16) / 255;
  return rgb(at(1), at(3), at(5));
}

/** `over` at `share` strength on `under`. */
function mixed(over: RGB, under: RGB, share: number): RGB {
  const part = (key: 'red' | 'green' | 'blue') =>
    over[key] * share + under[key] * (1 - share);
  return rgb(part('red'), part('green'), part('blue'));
}

/**
 * The words a page sets, in Figtree. A letter its bold lacks (Greek) comes from
 * the letters font the apps' own marks use; one neither has loses its accent,
 * and is left out when nothing is left of it, never drawn as a box.
 */
class Type {
  private readonly fonts: { font: PDFFont; has: Set<number> }[];

  constructor(fonts: PDFFont[]) {
    this.fonts = fonts.map((each) => ({
      font: each,
      has: new Set(each.getCharacterSet()),
    }));
  }

  /** `words` as this page can set them. */
  settable(words: string): string {
    return [...words.normalize('NFC')]
      .map((letter) =>
        this.fontOf(letter)
          ? letter
          : [...letter.normalize('NFKD')]
              .filter((part) => this.fontOf(part))
              .join(''),
      )
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }

  width(words: string, size: number, tight = 0): number {
    const letters = [...words];
    return (
      letters.reduce(
        (sum, letter) =>
          sum + this.fontOf(letter)!.widthOfTextAtSize(letter, size),
        0,
      ) +
      Math.max(0, letters.length - 1) * tight * size
    );
  }

  /** Draws `words` with their left edge at `x` and their baseline at `y`. */
  draw(
    page: PDFPage,
    words: string,
    at: { x: number; y: number; size: number; color: RGB; tight?: number },
  ): void {
    const { size, color, y, tight = 0 } = at;
    let x = at.x;
    page.pushOperators(pushGraphicsState(), setCharacterSpacing(tight * size));
    for (const run of this.runs(words)) {
      page.drawText(run.words, { x, y, size, color, font: run.font });
      x += this.width(run.words, size, tight) + tight * size;
    }
    page.pushOperators(popGraphicsState());
  }

  /** Lines no wider than `width`, each as even as the words allow. */
  wrap(words: string, size: number, width: number, tight = 0): string[] {
    const fits = (line: string) => this.width(line, size, tight) <= width;
    const fill = (limit: number) => {
      const lines: string[] = [];
      for (const word of words.split(' ')) {
        const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
        if (lines.length > 0 && this.width(longer, size, tight) <= limit)
          lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      return lines;
    };
    const lines = fill(width);
    // The narrowest measure that takes no more lines: no word left on its own.
    let even = lines;
    for (let limit = width - size / 4; limit > width / 3; limit -= size / 4) {
      const tried = fill(limit);
      if (tried.length > lines.length || !tried.every(fits)) break;
      even = tried;
    }
    return even;
  }

  private fontOf(letter: string): PDFFont | undefined {
    const code = letter.codePointAt(0)!;
    return this.fonts.find(({ has }) => has.has(code))?.font;
  }

  private runs(words: string): { font: PDFFont; words: string }[] {
    const runs: { font: PDFFont; words: string }[] = [];
    for (const letter of words) {
      const its = this.fontOf(letter)!;
      const last = runs.at(-1);
      if (last?.font === its) last.words += letter;
      else runs.push({ font: its, words: letter });
    }
    return runs;
  }
}

/** A rounded box's edge, as path operators: to fill it, or to cut to it. */
function rounded(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): PDFOperator[] {
  // How far a curve's handles sit from a circle's corner.
  const k = radius * 0.4477;
  const right = x + width;
  const top = y + height;
  return [
    moveTo(x + radius, y),
    lineTo(right - radius, y),
    appendBezierCurve(right - k, y, right, y + k, right, y + radius),
    lineTo(right, top - radius),
    appendBezierCurve(right, top - k, right - k, top, right - radius, top),
    lineTo(x + radius, top),
    appendBezierCurve(x + k, top, x, top - k, x, top - radius),
    lineTo(x, y + radius),
    appendBezierCurve(x, y + k, x + k, y, x + radius, y),
    closePath(),
  ];
}

/** Runs `draw` with nothing showing outside a rounded box. */
function within(
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number; radius: number },
  draw: () => void,
): void {
  page.pushOperators(
    pushGraphicsState(),
    ...rounded(box.x, box.y, box.width, box.height, box.radius),
    clip(),
    endPath(),
  );
  draw();
  page.pushOperators(popGraphicsState());
}

/**
 * The page a chapter prints and puts up: its name in its own color, its code
 * with its photo in the middle, and what to do with it.
 */
@Injectable()
export class SignUpPageRenderer implements ISignUpPageRenderer {
  private readonly logger = new Logger(SignUpPageRenderer.name);

  async render(sign: SignUpPage): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    pdf.setProducer('Frapp');
    pdf.setCreator('Frapp');
    pdf.setTitle(`${sign.chapterName}: ${sign.line}`, {
      showInWindowTitleBar: true,
    });
    // Set letter by letter, so a pair is never drawn as one glyph or moved.
    const features = { liga: false, clig: false, kern: false };
    const type = new Type([
      await pdf.embedFont(font('Figtree-Bold'), { subset: true, features }),
      await pdf.embedFont(font('Figtree-Letters'), { subset: true, features }),
    ]);
    const logo = await embedLogo(pdf, sign.mark.logo, this.logger);
    const page = pdf.addPage([PAGE.width, PAGE.height]);

    const under = this.drawBand(page, type, sign);
    const floor = MARGIN + PLACE.size;
    const line = type.settable(sign.line);
    const link = type.settable(sign.link);
    // A long word for recruitment, or a long link, is set smaller, not cut.
    const fitted = (words: string, size: number, tight = 0) =>
      Math.min(size, (size * WIDTH) / type.width(words, size, tight));
    const lineSize = fitted(line, LINE.size, TIGHT);
    const linkSize = fitted(link, LINK.size);
    const words =
      LINE.size * LINE.leading + LINK.above + LINK.size * LINK.leading;
    const code = Math.min(CODE_MAX, under - floor - GAP * 3 - words);
    let top = under - (under - floor - code - GAP - words) / 2;

    this.drawCode(page, type, sign, logo, {
      x: (PAGE.width - code) / 2,
      top,
      size: code,
    });
    top -= code + GAP;
    const centered = (words: string, size: number, tight = 0) =>
      (PAGE.width - type.width(words, size, tight)) / 2;
    type.draw(page, line, {
      x: centered(line, lineSize, TIGHT),
      y: top - baseline(LINE.size * LINE.leading, lineSize),
      size: lineSize,
      color: INK,
      tight: TIGHT,
    });
    top -= LINE.size * LINE.leading + LINK.above;
    type.draw(page, link, {
      x: centered(link, linkSize),
      y: top - baseline(LINK.size * LINK.leading, linkSize),
      size: linkSize,
      color: LINK_INK,
    });

    const place = sign.place ? type.settable(sign.place) : '';
    if (place) {
      type.draw(page, place, {
        x: PAGE.width - MARGIN - type.width(place, PLACE.size),
        y: MARGIN,
        size: PLACE.size,
        color: PLACE_INK,
      });
    }
    return pdf.save();
  }

  /** The name and school on the chapter's color. Answers where it ends. */
  private drawBand(page: PDFPage, type: Type, sign: SignUpPage): number {
    const inner = WIDTH - BAND.x * 2;
    const primary = paint(sign.accent.primary);
    const onPrimary = paint(sign.accent.onPrimary);
    const name = this.setName(type, type.settable(sign.chapterName), inner);
    const school = type.settable(sign.school);
    const schoolLines = school
      ? type.wrap(school, SCHOOL.size, inner).slice(0, SCHOOL.lines)
      : [];
    const nameBox = name.size * NAME_LEADING;
    const schoolBox = SCHOOL.size * SCHOOL.leading;
    const height =
      BAND.y * 2 +
      name.lines.length * nameBox +
      (schoolLines.length > 0
        ? SCHOOL.above + schoolLines.length * schoolBox
        : 0);
    const bottom = PAGE.height - MARGIN - height;
    const box = { x: MARGIN, y: bottom, width: WIDTH, height };
    within(page, { ...box, radius: BAND.radius }, () =>
      page.drawRectangle({ ...box, color: primary }),
    );

    let top = PAGE.height - MARGIN - BAND.y;
    for (const words of name.lines) {
      type.draw(page, words, {
        x: MARGIN + BAND.x,
        y: top - baseline(nameBox, name.size),
        size: name.size,
        color: onPrimary,
        tight: TIGHT,
      });
      top -= nameBox;
    }
    top -= SCHOOL.above;
    for (const words of schoolLines) {
      type.draw(page, words, {
        x: MARGIN + BAND.x,
        y: top - baseline(schoolBox, SCHOOL.size),
        size: SCHOOL.size,
        color: mixed(onPrimary, primary, 0.86),
      });
      top -= schoolBox;
    }
    return bottom;
  }

  /** The largest the name goes: on one line if it can, never past the edge. */
  private setName(
    type: Type,
    name: string,
    width: number,
  ): { size: number; lines: string[] } {
    for (const { size, lines: most } of NAME_SIZES) {
      const lines = type.wrap(name, size, width, TIGHT);
      const fits = lines.every(
        (line) => type.width(line, size, TIGHT) <= width,
      );
      if (fits && lines.length <= most) return { size, lines };
    }
    const { size, lines: most } = NAME_SIZES.at(-1)!;
    const lines = type.wrap(name, size, width, TIGHT).slice(0, most);
    const widest = Math.max(
      ...lines.map((line) => type.width(line, size, TIGHT)),
    );
    return { size: Math.min(size, (size * width) / widest), lines };
  }

  private drawCode(
    page: PDFPage,
    type: Type,
    sign: SignUpPage,
    logo: PDFImage | null,
    at: { x: number; top: number; size: number },
  ): void {
    const { side, path, hole }: QrDrawing = drawQr(sign.url, { mark: true });
    const square = at.size / side;
    page.drawSvgPath(path, { x: at.x, y: at.top, scale: square, color: INK });

    const { at: from, size: across } = hole!;
    const size = (across - MARK.edge * 2) * square;
    const x = at.x + (from + MARK.edge) * square;
    const y = at.top - (from + across - MARK.edge) * square;
    const box = { x, y, width: size, height: size };
    within(page, { ...box, radius: size * MARK.radius }, () => {
      page.drawRectangle({ ...box, color: paint(sign.accent.primary) });
      if (logo) {
        // Fills the square, as the mark does in the apps.
        const scale = Math.max(size / logo.width, size / logo.height);
        const width = logo.width * scale;
        const height = logo.height * scale;
        page.drawImage(logo, {
          x: x + (size - width) / 2,
          y: y + (size - height) / 2,
          width,
          height,
        });
        return;
      }
      const letters = type.settable(sign.mark.letters);
      if (!letters) return;
      const room = size * (1 - MARK.inset * 2);
      const asked = size * MARK.letters;
      const set = Math.min(asked, (asked * room) / type.width(letters, asked));
      type.draw(page, letters, {
        x: x + (size - type.width(letters, set)) / 2,
        y: y + size - baseline(size, set),
        size: set,
        color: paint(sign.accent.onPrimary),
      });
    });
  }
}
