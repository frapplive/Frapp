/**
 * The time buckets #7512's recorder counts requests into, so a minute's
 * median and slowest 5% can be added to other minutes' and stay right: an
 * hour's or a week's percentiles come from the summed counts, never from an
 * average of averages.
 *
 * Bucket 0 holds answers under 1 ms. Bucket `i` (1 to 127) holds
 * `[2^((i-1)/8), 2^(i/8))` ms, so each bucket is about 9% wider than the one
 * below it and a percentile read back from the counts is within about 4.5%
 * of the exact one. The last bucket also takes everything past about 56 s.
 *
 * The console reads the same buckets (`apps/console/src/api-speed.ts`). Both
 * specs check the same test vector, so neither can change alone.
 */
export const SPEED_BUCKETS = 128;
const STEPS_PER_DOUBLING = 8;

/** The bucket a request that took `ms` is counted in. */
export function speedBucket(ms: number): number {
  if (!(ms >= 1)) return 0;
  const index = 1 + Math.floor(Math.log2(ms) * STEPS_PER_DOUBLING);
  return Math.min(SPEED_BUCKETS - 1, index);
}

/** The lower and upper bound of bucket `index`, in ms. */
export function bucketBounds(index: number): [number, number] {
  if (index <= 0) return [0, 1];
  return [
    2 ** ((index - 1) / STEPS_PER_DOUBLING),
    2 ** (index / STEPS_PER_DOUBLING),
  ];
}

/**
 * Counts as sent and stored: `[bucket, count, bucket, count, …]`, only the
 * buckets that counted something, lowest first. A minute of one route
 * usually fills a handful, so this keeps each stored row small.
 */
export type SparseCounts = number[];

export function toSparse(counts: ArrayLike<number>): SparseCounts {
  const out: number[] = [];
  for (let i = 0; i < counts.length; i += 1) {
    if (counts[i] > 0) out.push(i, counts[i]);
  }
  return out;
}

/**
 * The `q` quantile (0.5 for the median, 0.95 for the slowest 5%) of the
 * sparse counts, read inside its bucket on a log scale, or null for none.
 */
export function quantileOf(sparse: SparseCounts, q: number): number | null {
  let total = 0;
  for (let i = 1; i < sparse.length; i += 2) total += sparse[i];
  if (total === 0) return null;
  const rank = q * total;
  let seen = 0;
  for (let i = 0; i < sparse.length; i += 2) {
    const count = sparse[i + 1];
    if (seen + count >= rank) {
      const [low, high] = bucketBounds(sparse[i]);
      const within = count === 0 ? 0.5 : (rank - seen) / count;
      if (low === 0) return high * within;
      return low * (high / low) ** within;
    }
    seen += count;
  }
  return bucketBounds(sparse[sparse.length - 2])[1];
}
