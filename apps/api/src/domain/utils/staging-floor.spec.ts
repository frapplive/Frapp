import { stagingFloor } from './staging-floor';

const R1 = '0.14.0-113ba017a145';
const R2 = '0.15.0-0123456789ab';

describe('stagingFloor (#6487)', () => {
  it('is null with no installable build', () => {
    expect(stagingFloor([])).toBeNull();
  });

  it("is the newest runtime's only build", () => {
    expect(
      stagingFloor([
        { build: 23, version: '0.14.0', runtime: R1 },
        { build: 27, version: '0.15.0', runtime: R2 },
      ]),
    ).toEqual({ version: [0, 15, 0], build: 27 });
  });

  it("is the oldest build of the newest runtime, so a forced rebuild doesn't strand the first", () => {
    expect(
      stagingFloor([
        { build: 29, version: '0.15.0', runtime: R2 },
        { build: 23, version: '0.14.0', runtime: R1 },
        { build: 27, version: '0.15.0', runtime: R2 },
      ]),
    ).toEqual({ version: [0, 15, 0], build: 27 });
  });

  it('orders by version before build', () => {
    expect(
      stagingFloor([
        { build: 40, version: '0.14.0', runtime: R1 },
        { build: 3, version: '0.15.0', runtime: R2 },
      ]),
    ).toEqual({ version: [0, 15, 0], build: 3 });
  });

  it('ignores a row whose version does not parse', () => {
    expect(
      stagingFloor([
        { build: 23, version: '0.14.0', runtime: R1 },
        { build: 99, version: '1.0.0+5', runtime: R2 },
        { build: 98, version: 'nope', runtime: R2 },
      ]),
    ).toEqual({ version: [0, 14, 0], build: 23 });
  });
});
