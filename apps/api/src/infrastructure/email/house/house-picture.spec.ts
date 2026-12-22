import type { HouseCounts } from '@repo/validation/house';
import sharp from 'sharp';
import { drawable, drawHousePicture, housePictureSvg } from './house-picture';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const counts: HouseCounts = { home: 30, total: 47, yours: 'seat' };
const accent = { primary: '#8b93ff', onPrimary: '#0b0a0d' };

const draw = (input: Partial<Parameters<typeof drawHousePicture>[0]> = {}) =>
  drawHousePicture({
    counts,
    marks: ['N'],
    accent: null,
    maxWidth: 432,
    maxHeight: 360,
    ...input,
  });

const svgOf = (marks: string[]) =>
  housePictureSvg({ counts, marks, accent }, 400);

describe('drawHousePicture (#6566)', () => {
  it('draws a PNG at twice its size in the email', async () => {
    const picture = await draw();
    expect(picture.png.subarray(0, 4)).toEqual(PNG);
    const meta = await sharp(picture.png).metadata();
    expect(meta.width).toBe(picture.width * 2);
    expect(Math.abs(meta.height - picture.height * 2)).toBeLessThanOrEqual(1);
  });

  it('draws the same picture from the same house', async () => {
    const [a, b] = await Promise.all([draw(), draw()]);
    expect(a.png.equals(b.png)).toBe(true);
  });

  it('fits both the width and the height, whole', async () => {
    const wide = await draw();
    expect(wide.width).toBe(432);
    expect(wide.height).toBeLessThanOrEqual(360);
    const low = await draw({ maxHeight: 145 });
    expect(low.height).toBe(145);
    expect(low.width / low.height).toBeCloseTo(wide.width / wide.height, 1);
  });

  it('is the same size for a chapter of 1 and of 80', async () => {
    const [small, big] = await Promise.all([
      draw({ counts: { home: 1, total: 2, yours: 'seat' } }),
      draw({ counts: { home: 80, total: 81, yours: 'seat' } }),
    ]);
    expect([small.width, small.height]).toEqual([big.width, big.height]);
    expect(small.png.equals(big.png)).toBe(false);
  });

  it("draws in the chapter's colour when it has one", async () => {
    const [own, gold] = await Promise.all([draw({ accent }), draw()]);
    expect(own.png.equals(gold.png)).toBe(false);
  });
});

describe('housePictureSvg', () => {
  it('draws the mark as an outline, never text a font must draw', () => {
    const svg = svgOf(['N']);
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('<image');
    expect(svg).toContain(`fill="${accent.onPrimary}"`);
  });

  it('draws the first mark its font has, and never an empty box', () => {
    expect(drawable('FIJI')).toBe(true);
    expect(drawable('ΦΓΔ')).toBe(false);
    expect(drawable('李')).toBe(false);
    // A Greek short name gives way to the initials.
    expect(svgOf(['ΦΓΔ', 'NF'])).toBe(svgOf(['NF']));
    // Nothing drawable: a plain mark, no letters at all.
    expect(svgOf(['ΦΓΔ'])).toBe(svgOf([]));
    expect(svgOf([])).not.toBe(svgOf(['NF']));
  });
});
