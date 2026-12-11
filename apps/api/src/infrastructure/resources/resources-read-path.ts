import type { ResourcesReadPath } from '#domain/repositories/resources-one-trip-reader.interface';

/**
 * `RESOURCES_READ_PATH` as the API reads it (#7606, PROOF ONLY): `a` or `b`
 * for a one-trip way, anything else (unset included) for today's path, so a
 * typo never switches a deployed API off the path it runs.
 */
export function resourcesReadPath(
  value: string | undefined,
): ResourcesReadPath {
  const path = value?.trim().toLowerCase();
  return path === 'a' || path === 'b' ? path : 'today';
}
