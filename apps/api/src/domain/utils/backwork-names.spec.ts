import { checkBackworkNames, type BackworkNamesOutput } from './backwork-names';

const page = { width: 1000, height: 1400 };
const answer = (over: Partial<BackworkNamesOutput>): BackworkNamesOutput => ({
  names: [],
  sure: true,
  filled_in: false,
  heading: null,
  ...over,
});

describe('checkBackworkNames', () => {
  it('turns pixels into shares of the page, with a little room around each', () => {
    const { boxes, sure } = checkBackworkNames(
      answer({ names: [{ left: 200, top: 140, right: 500, bottom: 210 }] }),
      page,
    );
    expect(sure).toBe(true);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].x).toBeCloseTo(0.192);
    expect(boxes[0].y).toBeCloseTo(0.095);
    expect(boxes[0].width).toBeCloseTo(0.316);
    expect(boxes[0].height).toBeCloseTo(0.06);
  });

  it('holds a box inside the page, and reads its corners in either order', () => {
    const { boxes } = checkBackworkNames(
      answer({ names: [{ left: 1020, top: 60, right: 900, bottom: -5 }] }),
      page,
    );
    expect(boxes[0].y).toBe(0);
    expect(boxes[0].x + boxes[0].width).toBeCloseTo(1);
  });

  it.each([
    ['off the page', { left: 3000, top: 10, right: 3200, bottom: 40 }],
    ['most of the page', { left: 0, top: 0, right: 1000, bottom: 1300 }],
  ])("drops a box that can't be a name (%s) and asks for a look", (_, name) => {
    const found = checkBackworkNames(answer({ names: [name] }), page);
    expect(found.boxes).toEqual([]);
    expect(found.sure).toBe(false);
  });

  it('keeps the heading on one line, and a blank one as none', () => {
    expect(
      checkBackworkNames(answer({ heading: ' CHEM 1010\n Exam 2 ' }), page)
        .heading,
    ).toBe('CHEM 1010 Exam 2');
    expect(checkBackworkNames(answer({ heading: ' ' }), page).heading).toBe(
      null,
    );
  });
});
