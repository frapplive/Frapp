import { isBelowMinimum } from '#domain/constants/client-version';
import { stagingFloor } from './staging-floor';

const R1 = '0.14.0-113ba017a145';
const R2 = '0.15.0-0123456789ab';
const R3 = '0.15.0-fedcba987654';

const at = (version: [number, number, number], build: number) => ({
  version,
  build,
});

describe('stagingFloor (#6487)', () => {
  it('is null before anything was published, or with no build recorded', () => {
    expect(
      stagingFloor(null, [{ build: 23, version: '0.14.0', runtime: R1 }]),
    ).toBeNull();
    expect(stagingFloor(R2, [])).toBeNull();
  });

  it('blocks the retired runtime and lets the current one through', () => {
    const floor = stagingFloor(R2, [
      { build: 23, version: '0.14.0', runtime: R1 },
      { build: 27, version: '0.15.0', runtime: R2 },
    ]);
    expect(floor).toEqual(at([0, 14, 0], 24));
    expect(isBelowMinimum(at([0, 14, 0], 23), floor!)).toBe(true);
    expect(isBelowMinimum(at([0, 15, 0], 27), floor!)).toBe(false);
  });

  // Nobody may be sent to a build that isn't installable yet.
  it("is null while the current runtime's build isn't recorded", () => {
    expect(
      stagingFloor(R2, [{ build: 23, version: '0.14.0', runtime: R1 }]),
    ).toBeNull();
  });

  // A revert takes main back to R1, whose binary is still installable and
  // gets the updates again; R2's newer build must not become the floor.
  it('follows the published runtime after a revert, never past its builds', () => {
    const floor = stagingFloor(R1, [
      { build: 20, version: '0.14.0', runtime: R3 },
      { build: 23, version: '0.14.0', runtime: R1 },
      { build: 31, version: '0.15.0', runtime: R2 },
    ]);
    expect(floor).toEqual(at([0, 14, 0], 21));
    expect(isBelowMinimum(at([0, 14, 0], 23), floor!)).toBe(false);
    expect(isBelowMinimum(at([0, 15, 0], 31), floor!)).toBe(false);
  });

  // Build 27 of R2 reached Play but was never recorded (its run gave up on the
  // upload); only the rebuild, 29, was. 27 still gets updates.
  it('leaves an unrecorded build above the newest retired one alone', () => {
    const floor = stagingFloor(R2, [
      { build: 23, version: '0.15.0', runtime: R1 },
      { build: 29, version: '0.15.0', runtime: R2 },
    ]);
    expect(floor).toEqual(at([0, 15, 0], 24));
    expect(isBelowMinimum(at([0, 15, 0], 27), floor!)).toBe(false);
  });

  it('takes the newest retired build across versions', () => {
    expect(
      stagingFloor(R2, [
        { build: 40, version: '0.13.0', runtime: R3 },
        { build: 12, version: '0.14.0', runtime: R1 },
        { build: 50, version: '0.15.0', runtime: R2 },
      ]),
    ).toEqual(at([0, 14, 0], 13));
  });

  it('ignores a row whose version does not parse', () => {
    expect(
      stagingFloor(R2, [
        { build: 23, version: '0.14.0', runtime: R1 },
        { build: 26, version: 'nope', runtime: R1 },
        { build: 27, version: '0.15.0', runtime: R2 },
      ]),
    ).toEqual(at([0, 14, 0], 24));
  });
});
