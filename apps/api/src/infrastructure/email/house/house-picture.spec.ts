import { HOUSE_PICTURE } from '@repo/validation';
import { layoutHouse, type HouseInput } from '@repo/validation/house-layout';
import sharp from 'sharp';
import { drawable, drawHousePicture, houseSvg } from './house-picture';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const G = HOUSE_PICTURE.geometry;

/** A made-up house: `classes` classes of `size`, initials only, your seat on the newest. */
function house(
  classes: number,
  size = 4,
  extra: Partial<HouseInput> = {},
): HouseInput {
  return {
    classes: Array.from({ length: classes }, (_, index) => ({
      id: `c${index}`,
      name: `Class ${index + 1}`,
    })),
    residents: Array.from({ length: classes * size }, (_, index) => ({
      id: `m${index}`,
      name: 'A B',
      photo: null,
      classId: `c${Math.floor(index / size)}`,
      joinedAt: '2026-01-01T00:00:00.000Z',
    })),
    invitedPending: 0,
    viewer: { seatClassId: `c${classes - 1}` },
    seenAt: null,
    ...extra,
  };
}

const draw = (input: HouseInput, maxWidth = 432, maxHeight = 360) =>
  drawHousePicture({
    house: input,
    marks: ['N'],
    accent: null,
    maxWidth,
    maxHeight,
  });

const accent = { primary: '#8b93ff', onPrimary: '#0b0a0d' };
const svgOf = (input: HouseInput, marks: string[] = ['N']) =>
  houseSvg(layoutHouse(input, G), marks, accent, 1);

describe('drawHousePicture (#6566)', () => {
  it('draws a PNG at twice its size in the email', async () => {
    const picture = await draw(house(3));
    expect(picture.png.subarray(0, 4)).toEqual(PNG);
    const meta = await sharp(picture.png).metadata();
    expect(meta.width).toBe(picture.width * 2);
    expect(Math.abs(meta.height - picture.height * 2)).toBeLessThanOrEqual(1);
  });

  it('draws the same picture from the same house', async () => {
    const [a, b] = await Promise.all([draw(house(4)), draw(house(4))]);
    expect(a.png.equals(b.png)).toBe(true);
  });

  it('fits a wide house to the email, and keeps a small one its size', async () => {
    const wide = await draw(house(3, 12));
    expect(wide.width).toBe(432);
    const small = await draw(house(1, 2));
    expect(small.width).toBeLessThan(432);
  });

  it('draws a taller house smaller to keep it to its height', async () => {
    const layout = layoutHouse(house(8, 4), G);
    const natural = { width: layout.width + 40, height: layout.height + 40 };
    expect(natural.height).toBeGreaterThan(360);
    const picture = await draw(house(8, 4));
    expect(picture.height).toBeLessThanOrEqual(360);
    // Scaled, not cut: the whole house keeps its proportions.
    expect(picture.width / picture.height).toBeCloseTo(
      natural.width / natural.height,
      1,
    );
  });

  it('cuts a house too tall to read when scaled, keeping its ground floor', async () => {
    const tall = await draw(house(16, 4));
    expect(tall.height).toBeLessThanOrEqual(360);
    const layout = layoutHouse(house(16, 4), G);
    // Cut, not squeezed: wider for its height than the whole house.
    expect(tall.width / tall.height).toBeGreaterThan(
      (layout.width + 40) / (layout.height + 40),
    );
  });

  it('keeps a small house its own size', async () => {
    const layout = layoutHouse(house(2, 2), G);
    const short = await draw(house(2, 2));
    expect(short.height).toBe(Math.round(layout.height + 40));
  });

  it('counts the rooms besides yours, for its words', async () => {
    expect((await draw(house(2, 3))).rooms).toBe(6);
    expect((await draw(house(1, 2))).rooms).toBe(2);
  });

  it("draws in the chapter's colour when it has one", async () => {
    const own = await drawHousePicture({
      house: house(1),
      marks: ['N'],
      accent,
      maxWidth: 432,
      maxHeight: 360,
    });
    expect(own.png.equals((await draw(house(1))).png)).toBe(false);
  });
});

describe('houseSvg', () => {
  it('draws initials only, never a photo or a name', () => {
    const input = house(1, 1);
    const svg = svgOf({
      ...input,
      residents: [
        {
          ...input.residents[0],
          name: 'Owen Hart',
          photo: 'https://storage.example/face.jpg',
        },
      ],
    });
    expect(svg).not.toContain('face.jpg');
    expect(svg).not.toContain('<image');
    expect(svg).not.toContain('Owen');
    // Letters are outlines, never text a font must draw.
    expect(svg).not.toContain('<text');
  });

  it('leaves alumni out and puts a member with no class on a floor of their own', () => {
    const input = house(2, 2);
    const residents = [
      ...input.residents,
      {
        id: 'alum',
        name: 'X Y',
        photo: null,
        classId: 'c0',
        joinedAt: '',
        alumni: true,
      },
      { id: 'nobody', name: 'Z Z', photo: null, classId: null, joinedAt: '' },
    ];
    const layout = layoutHouse({ ...input, residents }, G);
    expect(layout.rooms.map((room) => room.key)).not.toContain('member:alum');
    expect(layout.floors.some((floor) => floor.label === null)).toBe(true);
  });

  it('outlines your waiting room in the chapter colour, dashed', () => {
    expect(svgOf(house(1))).toContain(
      `stroke="${accent.primary}" stroke-width="1" stroke-dasharray`,
    );
  });

  it('draws a bid still out as a dashed room, not a lit one', () => {
    const input = house(1, 1);
    const out = {
      ...input,
      residents: [{ ...input.residents[0], waiting: true }],
    };
    const svg = svgOf(out);
    expect(svg).toContain(
      `stroke="${HOUSE_PICTURE.colors.houseBlueprint}" stroke-width="1" stroke-dasharray`,
    );
    expect(svg).not.toContain('url(#lit)');
    expect(svgOf(input)).toContain('url(#lit)');
  });

  it('draws the first mark its font has, and never an empty box', () => {
    expect(drawable('FIJI')).toBe(true);
    expect(drawable('ΦΓΔ')).toBe(false);
    expect(drawable('李')).toBe(false);
    // A Greek short name gives way to the initials.
    expect(svgOf(house(1), ['ΦΓΔ', 'NF'])).toBe(svgOf(house(1), ['NF']));
    // Nothing drawable: a plain gable, no letters at all.
    const plain = svgOf(house(1), ['ΦΓΔ']);
    expect(plain.length).toBeLessThan(svgOf(house(1), ['NF']).length);
  });

  it("leaves out a member's initials the font can't draw", () => {
    const input = house(1, 1);
    const named = (name: string) =>
      svgOf({ ...input, residents: [{ ...input.residents[0], name }] });
    expect(named('李 王')).not.toContain('<circle');
    expect(named('A B')).toContain('<circle');
  });
});
