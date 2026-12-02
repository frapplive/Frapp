import type { StagingAppBuild } from '#domain/entities';

export const STAGING_APP_BUILD_REPOSITORY = 'STAGING_APP_BUILD_REPOSITORY';

/**
 * `staging_app_builds` (#6487): the Frapp Staging binaries a tester can
 * install, which the Staging app workflow writes and the staging API's
 * client policy reads.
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
}
