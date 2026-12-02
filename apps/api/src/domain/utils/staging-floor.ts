import {
  isBelowMinimum,
  parseVersionWithBuild,
  type VersionWithBuild,
} from '#domain/constants/client-version';
import type { StagingAppBuild } from '#domain/entities';

/**
 * The oldest Frapp Staging build that still gets OTA updates, as far as the
 * installable builds can tell (#6487), or null when there are none.
 *
 * A staging binary takes updates only while its runtime is the one `main`
 * publishes for, and every native change moves the runtime and gets a new
 * binary (`staging-app.yml`). So the newest installable build's runtime is
 * where updates go once a tester can move to it, and every build of an older
 * runtime is stranded. The floor is the oldest installable build of that
 * runtime: a forced rebuild of the same runtime doesn't strand the first one.
 *
 * Only installable builds count, so while a new runtime's binary isn't
 * installable yet the floor stays on the previous runtime's: nobody is sent
 * to a build they can't get. Its phones miss the newest updates meanwhile,
 * which is what the store can offer.
 *
 * `builds` is one platform's rows. A row whose version doesn't parse is
 * ignored, so a bad row can lower the floor but never raise it.
 */
export function stagingFloor(
  builds: readonly Pick<StagingAppBuild, 'build' | 'version' | 'runtime'>[],
): VersionWithBuild | null {
  const parsed = builds.flatMap((row) => {
    const version = parseVersionWithBuild(row.version);
    return version && version.build === null && Number.isSafeInteger(row.build)
      ? [{ runtime: row.runtime, at: { ...version, build: row.build } }]
      : [];
  });
  if (parsed.length === 0) return null;
  const newest = parsed.reduce((a, b) => (isBelowMinimum(a.at, b.at) ? b : a));
  return parsed
    .filter((row) => row.runtime === newest.runtime)
    .reduce((a, b) => (isBelowMinimum(b.at, a.at) ? b : a)).at;
}
