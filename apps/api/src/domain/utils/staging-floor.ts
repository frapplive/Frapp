import {
  isBelowMinimum,
  parseVersionWithBuild,
  type VersionWithBuild,
} from '#domain/constants/client-version';
import type { StagingAppBuild } from '#domain/entities';

type Row = Pick<StagingAppBuild, 'build' | 'version' | 'runtime'>;

/**
 * Frapp Staging's automatic minimum for one platform (#6487), or null for
 * none: just above the newest recorded build of a retired runtime.
 *
 * A staging binary takes OTA updates only while its runtime is the one the
 * Staging app workflow publishes for, `current`. Every build of another
 * runtime is stranded, but only the recorded ones are known, and builds can
 * be missing from the record (an upload confirmed after its run gave up, a
 * build number the log didn't show). So the rule blocks only what it can
 * prove is stranded and leaves a way out:
 *
 *   * The current runtime must have a recorded, installable build, or there is
 *     nowhere to send a member: no floor.
 *   * Only builds of other runtimes that are older than the current runtime's
 *     oldest recorded build count as retired, so the floor can never reach a
 *     build a member is being sent to. A newer build of an older runtime (after
 *     a revert brings `main` back to it) is stranded too, but blocking it would
 *     mean blocking past the current builds, so it is left alone.
 *   * The floor sits one build above the newest retired build. An unrecorded
 *     build between that and the current runtime's oldest recorded one, which
 *     may well be of the current runtime, is not blocked.
 *
 * Every doubt resolves to no block. A row whose version doesn't parse is
 * ignored.
 */
export function stagingFloor(
  current: string | null,
  builds: readonly Row[],
): VersionWithBuild | null {
  if (!current) return null;
  const parsed = builds.flatMap((row) => {
    const version = parseVersionWithBuild(row.version);
    return version && version.build === null && Number.isSafeInteger(row.build)
      ? [{ runtime: row.runtime, at: { ...version, build: row.build } }]
      : [];
  });
  const target = parsed
    .filter((row) => row.runtime === current)
    .map((row) => row.at)
    .reduce<VersionWithBuild | null>(
      (oldest, at) =>
        oldest === null || isBelowMinimum(at, oldest) ? at : oldest,
      null,
    );
  if (target === null) return null;
  const retired = parsed
    .filter((row) => row.runtime !== current && isBelowMinimum(row.at, target))
    .map((row) => row.at)
    .reduce<VersionWithBuild | null>(
      (newest, at) =>
        newest === null || isBelowMinimum(newest, at) ? at : newest,
      null,
    );
  return retired === null
    ? null
    : { version: retired.version, build: (retired.build ?? 0) + 1 };
}
