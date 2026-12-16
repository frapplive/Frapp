import { HOUSE_PICTURE } from '@repo/validation';
import { layoutHouse, type HouseInput } from '@repo/validation/house-layout';
import sharp from 'sharp';
import { drawHousePicture, houseSvg } from './house-picture';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** A made-up house: `classes` classes of `size`, initials only. */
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

const draw = (input: HouseInput, maxWidth = 432) =>
  drawHousePicture({ house: input, mark: 'N', accent: null, maxWidth });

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

  it('fits a house of nine classes to the email, and keeps a small one its size', async () => {
    const big = await draw(house(9, 12));
    expect(big.width).toBe(432);
    const small = await draw(house(1, 2));
    expect(small.width).toBeLessThan(432);
    expect(small.rooms).toBe(3);
  });

  it('counts every room it draws, yours included', async () => {
    const picture = await draw(house(2, 3));
    expect(picture.rooms).toBe(7);
  });
});

describe('houseSvg', () => {
  const accent = { primary: '#8b93ff', onPrimary: '#0b0a0d' };

  it('draws initials only, never a photo or a name', () => {
    const input = house(1, 1);
    const withPhoto: HouseInput = {
      ...input,
      residents: [
        {
          ...input.residents[0],
          name: 'Owen Hart',
          photo: 'https://storage.example/face.jpg',
        },
      ],
    };
    const svg = houseSvg(
      layoutHouse(withPhoto, HOUSE_PICTURE.geometry),
      'N',
      accent,
      1,
    );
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
    const layout = layoutHouse({ ...input, residents }, HOUSE_PICTURE.geometry);
    expect(layout.rooms.map((room) => room.key)).not.toContain('member:alum');
    expect(layout.floors.some((floor) => floor.label === null)).toBe(true);
    const svg = houseSvg(layout, 'N', accent, 1);
    expect(svg.match(/<rect/g)!.length).toBeGreaterThan(layout.rooms.length);
  });

  it('outlines your waiting room in the chapter colour', () => {
    const svg = houseSvg(
      layoutHouse(house(1), HOUSE_PICTURE.geometry),
      'N',
      accent,
      1,
    );
    expect(svg).toContain(
      `stroke="${accent.primary}" stroke-width="1" stroke-dasharray`,
    );
  });
});
