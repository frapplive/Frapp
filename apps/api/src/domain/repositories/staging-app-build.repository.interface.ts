import type { StagingAppBuild } from '#domain/entities';

export const STAGING_APP_BUILD_REPOSITORY = 'STAGING_APP_BUILD_REPOSITORY';

/**
 * `staging_app_builds` and `staging_app_runtime` (#6487): the Frapp Staging
 * binaries a tester can install, and the runtime staging last published an
 * update for. The Staging app workflow writes both; the staging API's client
 * policy reads them.
 */
export interface IStagingAppBuildRepository {
  /**
   * One platform's installable builds, highest build first, at most `limit`.
   * Throws on a failed read.
   */
  listInstallable(
    platform: StagingAppBuild['platform'],
    limit: number,
  ): Promise<StagingAppBuild[]>;

  /** The runtime last published for, or null before the first. Throws on a failed read. */
  currentRuntime(): Promise<string | null>;
}
