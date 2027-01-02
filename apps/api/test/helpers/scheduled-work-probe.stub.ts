import type { ScheduledWorkProbe } from '../../src/application/workers/scheduled-work-probe.service';

/**
 * A `ScheduledWorkProbe` that answers every job the same way: due by default,
 * so a job's own spec drives its handler as before the probe existed.
 */
export function workDue(
  due = true,
): ScheduledWorkProbe & { isDue: jest.Mock; foundDue: jest.Mock } {
  return {
    isDue: jest.fn().mockResolvedValue(due),
    foundDue: jest.fn().mockResolvedValue(due),
  } as unknown as ScheduledWorkProbe & {
    isDue: jest.Mock;
    foundDue: jest.Mock;
  };
}
