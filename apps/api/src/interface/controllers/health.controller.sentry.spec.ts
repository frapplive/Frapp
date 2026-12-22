import * as Sentry from '@sentry/nestjs';
import { buildSentryOptions } from '../../infrastructure/observability/sentry-options';
import type { StripePriceConsistencyService } from '../../infrastructure/billing/stripe-price-consistency.service';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { HealthController } from './health.controller';

/**
 * What a health probe ships to Sentry, through the **real** SDK (#8177).
 *
 * `health.controller.spec.ts` mocks `@sentry/nestjs`, so it can't show that a
 * probe leaves no span. The construction follows `sentry-integration.spec.ts`:
 * production options, every span sampled, and a stub transport.
 */
const FIXTURE_DSN = 'https://fixturekey@o0.ingest.example.invalid/1';

describe('HealthController → Sentry (#8177)', () => {
  let sentTransactions: (string | undefined)[] = [];

  beforeAll(() => {
    Sentry.init({
      ...buildSentryOptions(FIXTURE_DSN),
      tracesSampleRate: 1,
      tracesSampler: () => 1,
      defaultIntegrations: false,
      integrations: [],
      transport: () => ({
        send: (envelope: unknown) => {
          const items = Array.isArray(envelope) ? envelope[1] : undefined;
          for (const [headers, payload] of (items ?? []) as [
            { type?: string },
            { transaction?: string },
          ][]) {
            if (headers?.type === 'transaction') {
              sentTransactions.push(payload.transaction);
            }
          }
          return Promise.resolve({ statusCode: 200 });
        },
        flush: () => Promise.resolve(true),
      }),
    });
  });

  beforeEach(() => {
    sentTransactions = [];
  });

  afterAll(async () => {
    await Sentry.close(2000);
  });

  it('sends nothing for a probe that outlives its request', async () => {
    // The SDK sends a span that ends after its request's transaction as a
    // transaction of its own. The probes are let run past their bound, so that
    // is how a lone slow one reached the database latency alert.
    const settle: (() => void)[] = [];
    // Starts its span a tick late, as the Supabase client starts its fetch.
    const slowCall = async (name: string) => {
      await Promise.resolve();
      return Sentry.startSpan(
        { name, op: 'http.client' },
        () =>
          new Promise<{ error: null }>((resolve) => {
            settle.push(() => resolve({ error: null }));
          }),
      );
    };
    const settleAfterRequest = async (run: () => Promise<unknown>) => {
      let running: Promise<unknown> = Promise.resolve();
      Sentry.startSpan(
        { name: 'GET /health', op: 'http.server', forceTransaction: true },
        () => {
          running = run();
        },
      );
      await Sentry.flush(2000);
      settle.splice(0).forEach((resolve) => resolve());
      await running;
      await Sentry.flush(2000);
      return sentTransactions.splice(0);
    };

    // The control: untouched, the late call does ship by itself.
    await expect(
      settleAfterRequest(() => slowCall('GET /rest/v1/chapters')),
    ).resolves.toEqual(['GET /health', 'GET /rest/v1/chapters']);

    const supabase = {
      from: () => ({
        select: () => ({ limit: () => slowCall('GET /rest/v1/chapters') }),
      }),
      storage: { listBuckets: () => slowCall('GET /storage/v1/bucket') },
    };
    const controller = new HealthController(
      supabase as unknown as FrappSupabaseClient,
      {} as StripePriceConsistencyService,
    );
    await expect(settleAfterRequest(() => controller.check())).resolves.toEqual(
      ['GET /health'],
    );
  });
});
