import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ClientPlatform,
  parseClientVersionHeader,
  type VersionWithBuild,
} from '#domain/constants/client-version';
import { stagingFloor } from '#domain/utils/staging-floor';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import {
  type IStagingAppBuildRepository,
  STAGING_APP_BUILD_REPOSITORY,
} from '#domain/repositories/staging-app-build.repository.interface';

/**
 * How long a read of `staging_app_builds` serves before the next one. The
 * check runs at every app launch; a new floor matters within minutes, not
 * the second.
 */
export const STAGING_FLOOR_TTL_MS = 5 * 60 * 1000;

/**
 * Rows read per platform, highest build first. The floor needs the current
 * runtime's builds and the newest retired ones below them; a runtime holds one
 * build unless a rebuild was forced, so twenty spans many native changes.
 */
export const STAGING_FLOOR_ROWS = 20;

/**
 * Frapp Staging's automatic minimum (#6487, the rule is {@link stagingFloor}),
 * so a phone stranded on a runtime that no longer gets OTA updates is told to
 * install the current build. Read from `staging_app_builds` and
 * `staging_app_runtime`, which the Staging app workflow writes. Staging only:
 * the client policy controller asks only when it serves Frapp Staging.
 */
@Injectable()
export class StagingAppFloorService {
  private readonly logger = new Logger(StagingAppFloorService.name);
  private readonly floors = new Map<
    ClientPlatform,
    { expiresAt: number; floor: Promise<VersionWithBuild | null> }
  >();

  constructor(
    @Inject(STAGING_APP_BUILD_REPOSITORY)
    private readonly builds: IStagingAppBuildRepository,
  ) {}

  /** The floor for the build in `header`, or null for no header or no floor. */
  async forHeader(
    header: string | string[] | undefined,
  ): Promise<VersionWithBuild | null> {
    const client = parseClientVersionHeader(header);
    return client ? this.forPlatform(client.platform) : null;
  }

  /**
   * One platform's floor, read at most once per {@link STAGING_FLOOR_TTL_MS}
   * and shared by every request in between. A failed read is no floor, and
   * is kept only as long as a good one, so the next window tries again.
   */
  private forPlatform(
    platform: ClientPlatform,
  ): Promise<VersionWithBuild | null> {
    const now = Date.now();
    const cached = this.floors.get(platform);
    if (cached && cached.expiresAt > now) return cached.floor;
    const floor = Promise.all([
      this.builds.currentRuntime(),
      this.builds.listInstallable(platform, STAGING_FLOOR_ROWS),
    ])
      .then(([current, builds]) => stagingFloor(current, builds))
      .catch((error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          `Couldn't read staging_app_builds for ${platform}, so no automatic floor applies`,
          error,
        );
        return null;
      });
    this.floors.set(platform, { expiresAt: now + STAGING_FLOOR_TTL_MS, floor });
    return floor;
  }
}
