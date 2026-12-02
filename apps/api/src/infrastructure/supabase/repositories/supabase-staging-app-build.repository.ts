import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { StagingAppBuild } from '#domain/entities';
import type { IStagingAppBuildRepository } from '#domain/repositories/staging-app-build.repository.interface';

/** `staging_app_builds` and `staging_app_runtime` (#6487); the contract is on {@link IStagingAppBuildRepository}. */
@Injectable()
export class SupabaseStagingAppBuildRepository implements IStagingAppBuildRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async listInstallable(
    platform: StagingAppBuild['platform'],
    limit: number,
  ): Promise<StagingAppBuild[]> {
    const { data, error } = await this.supabase
      .from('staging_app_builds')
      .select('platform, build, version, runtime, sha, installable_at')
      .eq('platform', platform)
      .order('build', { ascending: false })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async currentRuntime(): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('staging_app_runtime')
      .select('runtime')
      .eq('id', true)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.runtime ?? null;
  }
}
