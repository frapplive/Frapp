import { currentTrips, runCountingTrips, type RowWho } from './request-trips';
import { writeRow } from './rows';

/**
 * Runs one job apart from whatever started it, and leaves one `job` row about
 * `who` when it ends, even one with nothing to do, so a job that stopped shows
 * as a gap. It ended `failed` when it threw or lost work it caught itself; a
 * step it recovered from leaves only its `code`.
 */
export function runJob<T>(
  name: string,
  who: RowWho,
  fn: () => Promise<T>,
): Promise<T> {
  return runCountingTrips(async () => {
    const { row, openedAt } = currentTrips()!;
    row.about = () => who;
    let threw = true;
    try {
      const result = await fn();
      threw = false;
      return result;
    } finally {
      row.written = true;
      writeRow(
        {
          kind: 'job',
          name,
          outcome: threw || row.lost ? 'failed' : 'ok',
          code: row.code,
          ms: Math.round(performance.now() - openedAt),
          facts: row.facts,
        },
        who,
      );
    }
  });
}
