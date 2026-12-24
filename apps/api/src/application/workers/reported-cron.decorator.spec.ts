import * as fs from 'node:fs';
import * as path from 'node:path';
import 'reflect-metadata';
import { CronExpression } from '@nestjs/schedule';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { noteCaughtOnRow } from '../../infrastructure/observability/request-trips';
import { record, writeRow } from '../../infrastructure/observability/rows';
import { ReportedCron } from './reported-cron.decorator';

jest.mock('../../infrastructure/observability/report-caught-failure', () => {
  const path = '../../infrastructure/observability/report-caught-failure';
  const actual = jest.requireActual<{
    reportCaughtFailure: typeof reportCaughtFailure;
  }>(path);
  return { reportCaughtFailure: jest.fn(actual.reportCaughtFailure) };
});

jest.mock('../../infrastructure/observability/rows', () => ({
  ...jest.requireActual<object>('../../infrastructure/observability/rows'),
  writeRow: jest.fn(),
}));

const report = jest.mocked(reportCaughtFailure);

class Sweeps {
  ran = 0;

  @ReportedCron(CronExpression.EVERY_MINUTE)
  async handleNightlySweep(): Promise<void> {
    this.ran += 1;
    await Promise.resolve();
    throw new RangeError('Invalid time value');
  }

  @ReportedCron(CronExpression.EVERY_HOUR, { name: 'quiet' })
  async handleQuietSweep(): Promise<string> {
    this.ran += 1;
    return Promise.resolve('done');
  }

  @ReportedCron(CronExpression.EVERY_DAY_AT_4AM, { keepWhenMoved: true })
  async handleRetentionSweep(): Promise<string> {
    this.ran += 1;
    return Promise.resolve('purged');
  }
}

/**
 * Every scheduled handler reports a rejection through `reportCaughtFailure`
 * instead of leaving it to `@nestjs/schedule`'s raw `logger.error` (#3498).
 */
describe('ReportedCron', () => {
  beforeEach(() => report.mockClear());

  it('reports a rejection at error level under the handler’s site, and resolves', async () => {
    const sweeps = new Sweeps();

    await expect(sweeps.handleNightlySweep()).resolves.toBeUndefined();

    expect(sweeps.ran).toBe(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.anything(), {
      level: 'error',
      site: 'cron:handle-nightly-sweep',
      message: 'Sweeps.handleNightlySweep rejected; skipping this tick',
      error: expect.any(RangeError),
    });
  });

  it('passes a handler’s result through and reports nothing', async () => {
    const sweeps = new Sweeps();
    await expect(sweeps.handleQuietSweep()).resolves.toBe('done');
    expect(sweeps.ran).toBe(1);
    expect(report).not.toHaveBeenCalled();
  });

  it('leaves one row a run: ok with its counts, failed, or naming what it caught itself', async () => {
    class Jobs {
      @ReportedCron(CronExpression.EVERY_MINUTE)
      async handleSending(): Promise<void> {
        record('sent', { count: 2 });
        return Promise.resolve();
      }
      @ReportedCron(CronExpression.EVERY_MINUTE)
      async handleCatching(): Promise<void> {
        noteCaughtOnRow('reminder-insert', true);
        noteCaughtOnRow('push-receipts', true);
        return Promise.resolve();
      }
      @ReportedCron(CronExpression.EVERY_MINUTE)
      async handleRecovering(): Promise<void> {
        noteCaughtOnRow('push-receipts', false);
        return Promise.resolve();
      }
    }
    const write = jest.mocked(writeRow).mockClear();
    await new Jobs().handleSending();
    await new Jobs().handleCatching();
    await new Jobs().handleRecovering();
    await new Sweeps().handleNightlySweep();
    expect(write.mock.calls.map(([row]) => row)).toMatchObject([
      { name: 'handle-sending', outcome: 'ok', facts: { sent: { count: 2 } } },
      { name: 'handle-catching', outcome: 'failed', code: 'reminder-insert' },
      { name: 'handle-recovering', outcome: 'ok', code: 'push-receipts' },
      {
        name: 'handle-nightly-sweep',
        outcome: 'failed',
        code: 'cron:handle-nightly-sweep',
      },
    ]);
  });

  describe('on a staging whose chapter moved to production', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
    });

    it('skips every tick without running the handler', async () => {
      process.env = {
        ...saved,
        NODE_ENV: 'staging',
        SUPABASE_URL: 'https://hnoyzpidbmizhbqaiity.supabase.co',
        MOVED_TO_PRODUCTION: 'true',
      };
      const sweeps = new Sweeps();
      await expect(sweeps.handleQuietSweep()).resolves.toBeUndefined();
      await expect(sweeps.handleNightlySweep()).resolves.toBeUndefined();
      expect(sweeps.ran).toBe(0);
      expect(report).not.toHaveBeenCalled();
    });

    // Staging still holds a full copy of members' data, and its retention
    // dates are promises.
    it('keeps running a sweep marked keepWhenMoved', async () => {
      process.env = {
        ...saved,
        NODE_ENV: 'staging',
        SUPABASE_URL: 'https://hnoyzpidbmizhbqaiity.supabase.co',
        MOVED_TO_PRODUCTION: 'true',
      };
      const sweeps = new Sweeps();
      await expect(sweeps.handleRetentionSweep()).resolves.toBe('purged');
      expect(sweeps.ran).toBe(1);
    });

    it('never hands keepWhenMoved to the scheduler', () => {
      const options: unknown = Reflect.getMetadata(
        'SCHEDULE_CRON_OPTIONS',
        Sweeps.prototype.handleRetentionSweep,
      );
      expect(options).not.toHaveProperty('keepWhenMoved');
    });

    it('still runs them when the switch is off', async () => {
      process.env = {
        ...saved,
        NODE_ENV: 'staging',
        SUPABASE_URL: 'https://hnoyzpidbmizhbqaiity.supabase.co',
        MOVED_TO_PRODUCTION: 'false',
      };
      const sweeps = new Sweeps();
      await expect(sweeps.handleQuietSweep()).resolves.toBe('done');
      expect(sweeps.ran).toBe(1);
    });
  });

  it('registers the wrapper, not the bare method, with the scheduler', () => {
    // `@nestjs/schedule` reads its metadata off the function it will call.
    const handler = Sweeps.prototype.handleQuietSweep;
    expect(Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', handler)).toEqual(
      expect.objectContaining({
        cronTime: CronExpression.EVERY_HOUR,
        name: 'quiet',
      }),
    );
    expect(handler.name).toBe('handleQuietSweep');
  });

  it('is the only way the API schedules a handler', () => {
    const src = path.resolve(__dirname, '../..');
    const bare: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.spec.ts') &&
          full !== path.join(__dirname, 'reported-cron.decorator.ts') &&
          /@Cron\(/.test(fs.readFileSync(full, 'utf8'))
        ) {
          bare.push(path.relative(src, full));
        }
      }
    };
    walk(src);
    expect(bare).toEqual([]);
  });
});
