import {
  bucketBounds,
  quantileOf,
  SPEED_BUCKETS,
  speedBucket,
  toSparse,
} from './speed-buckets';

/**
 * The console reads the same buckets (`apps/console/src/api-speed.ts`), and
 * its spec checks this same vector, so neither side can change alone.
 */
const SHARED_VECTOR: [number, number][] = [
  [0, 0],
  [0.4, 0],
  [1, 1],
  [1.5, 5],
  [2, 9],
  [10, 27],
  [37, 42],
  [100, 54],
  [250, 64],
  [1000, 80],
  [60_000, 127],
  [Number.NaN, 0],
];

describe('speed buckets (#7512)', () => {
  it.each(SHARED_VECTOR)('puts %p ms in bucket %p', (ms, bucket) => {
    expect(speedBucket(ms)).toBe(bucket);
  });

  it('puts every time inside its bucket', () => {
    for (const ms of [1, 1.09, 3.3, 47, 512, 9_999, 40_000]) {
      const [low, high] = bucketBounds(speedBucket(ms));
      expect(ms).toBeGreaterThanOrEqual(low);
      expect(ms).toBeLessThan(high);
    }
    expect(speedBucket(1e9)).toBe(SPEED_BUCKETS - 1);
  });

  it('reads percentiles back within 5% of the exact ones', () => {
    // A long-tailed spread like a busy route's: most quick, some slow.
    const times: number[] = [];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 5000; i += 1) {
      times.push(20 * Math.exp(random() * 3.5) + random() * 5);
    }
    const counts = new Uint32Array(SPEED_BUCKETS);
    for (const ms of times) counts[speedBucket(ms)] += 1;
    const sorted = [...times].sort((a, b) => a - b);
    for (const q of [0.5, 0.95]) {
      const exact = sorted[Math.ceil(q * sorted.length) - 1];
      const read = quantileOf(toSparse(counts), q) as number;
      expect(Math.abs(read - exact) / exact).toBeLessThan(0.05);
    }
  });

  it('keeps only the buckets that counted something', () => {
    const counts = new Uint32Array(SPEED_BUCKETS);
    counts[3] = 2;
    counts[40] = 1;
    expect(toSparse(counts)).toEqual([3, 2, 40, 1]);
    expect(quantileOf([], 0.5)).toBeNull();
  });
});
