import { Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AnalyticsService } from '../../application/services/analytics.service';
import { ClientRowsService } from '../../application/services/client-rows.service';
import { LakeStateService } from '../../application/workers/lake-state.service';
import { RecordingRulesService } from '../../application/workers/recording-rules.service';
import { AnalyticsController } from '../../interface/controllers/analytics.controller';
import { RowController } from '../../interface/controllers/row.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { FeatureEventInterceptor } from '../../interface/interceptors/feature-event.interceptor';
import {
  ANALYTICS_PROVIDER,
  type IAnalyticsProvider,
} from '#domain/adapters/analytics.interface';
import { parsePosthogConfig } from '../../infrastructure/analytics/posthog-config';
import {
  ensurePosthogRuntime,
  shutdownPosthogRuntime,
  type PosthogEnvironment,
} from '../../infrastructure/analytics/posthog-runtime';
import { deploymentEnvironment } from '#domain/utils/deployment-environment';
import { AuthModule } from '../auth/auth.module';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SupabaseLakeStateRepository } from '../../infrastructure/supabase/repositories/supabase-lake-state.repository';
import { LAKE_STATE_REPOSITORY } from '#domain/repositories/lake-state.repository.interface';
import { SupabaseRecordingRulesRepository } from '../../infrastructure/supabase/repositories/supabase-recording-rules.repository';
import { RECORDING_RULES_REPOSITORY } from '#domain/repositories/recording-rules.repository.interface';

/**
 * The `environment` every PostHog event carries. Staging and
 * production share one project (Paul, 2026-12-02), so this is how they are
 * told apart; a laptop or CI run is `development`.
 */
export function posthogEnvironment(
  env: { NODE_ENV?: string; SUPABASE_URL?: string } = process.env,
): PosthogEnvironment {
  const deployment = deploymentEnvironment(env);
  return deployment === 'local' ? 'development' : deployment;
}

/** Log context for the provider-selection lines emitted by {@link selectAnalyticsProvider}. */
const ANALYTICS_PROVIDER_LOG_CONTEXT = 'AnalyticsProvider';

/**
 * Choose the analytics transport: PostHog when a valid project key is
 * configured, otherwise the no-op provider so local dev, tests, and CI run
 * without any analytics secret.
 *
 * The choice is always logged. It used to be silent, which made an environment
 * holding an `ANALYTICS_HMAC_SALT` but no `POSTHOG_API_KEY` read as fully
 * configured while every event terminated in the no-op. Named product
 * events still post to `POST /v1/analytics/events`, so this factory is the
 * API-side point where a missing or malformed `POSTHOG_API_KEY` is
 * observable. Same posture as the `Bootstrap` warning in `main.ts` — never
 * let a misconfigured environment look healthy.
 *
 * Exported (rather than inlined into the provider entry) so the selection can
 * be asserted directly, without standing up the whole module graph.
 */
export function selectAnalyticsProvider(
  config: ConfigService,
): IAnalyticsProvider {
  const parsed = parsePosthogConfig({
    POSTHOG_API_KEY: config.get<string>('POSTHOG_API_KEY'),
    POSTHOG_HOST: config.get<string>('POSTHOG_HOST'),
  });
  const runtime = ensurePosthogRuntime(config, {
    environment: posthogEnvironment(),
  });

  if (!parsed.config) {
    const salt = config.get<string>('ANALYTICS_HMAC_SALT');
    if (
      parsed.reason === 'malformed_key' ||
      parsed.reason === 'malformed_host'
    ) {
      Logger.warn(
        `POSTHOG_API_KEY configuration is ${parsed.reason} — analytics ` +
          'events use the no-op provider. Fix the key (`phc_…`) or host.',
        ANALYTICS_PROVIDER_LOG_CONTEXT,
      );
    } else if (salt) {
      Logger.warn(
        'ANALYTICS_HMAC_SALT is set but POSTHOG_API_KEY is not — analytics ' +
          'events are keyed and then discarded by the no-op provider. Set ' +
          'POSTHOG_API_KEY to deliver them.',
        ANALYTICS_PROVIDER_LOG_CONTEXT,
      );
    } else {
      Logger.log(
        'POSTHOG_API_KEY not set — analytics events use the no-op provider.',
        ANALYTICS_PROVIDER_LOG_CONTEXT,
      );
    }
    return runtime.analytics;
  }

  Logger.log(
    `Analytics events will be sent to PostHog at ${parsed.config.host}.`,
    ANALYTICS_PROVIDER_LOG_CONTEXT,
  );
  return runtime.analytics;
}

@Module({
  // MEMBER_REPOSITORY is provided directly rather than by importing
  // ChapterModule (which also exports it, and which this module used to
  // import). ChapterModule now depends on ActivationModule for the onboarding
  // milestone (#267), and ActivationModule depends on this one — importing
  // ChapterModule here would close that loop into a cycle. Providing the
  // repository directly is the same pattern BillingModule already uses, and
  // these Supabase repositories are stateless wrappers over the shared client,
  // so a second instance costs nothing.
  imports: [AuthModule],
  controllers: [AnalyticsController, RowController],
  providers: [
    AuthSyncInterceptor,
    AnalyticsService,
    ClientRowsService,
    RecordingRulesService,
    {
      provide: RECORDING_RULES_REPOSITORY,
      useClass: SupabaseRecordingRulesRepository,
    },
    LakeStateService,
    { provide: LAKE_STATE_REPOSITORY, useClass: SupabaseLakeStateRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    // The per-chapter opt-out read; provided directly for the same reason.
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    {
      provide: ANALYTICS_PROVIDER,
      inject: [ConfigService],
      useFactory: selectAnalyticsProvider,
    },
    // Global: sends a handler's `@FeatureEvent` after it succeeds (#593).
    // Provided here, beside the service it calls; Nest applies an
    // APP_INTERCEPTOR to every route whichever module provides it.
    { provide: APP_INTERCEPTOR, useClass: FeatureEventInterceptor },
  ],
  exports: [AnalyticsService, RecordingRulesService],
})
export class AnalyticsModule implements OnModuleDestroy {
  async onModuleDestroy(): Promise<void> {
    await shutdownPosthogRuntime();
  }
}
