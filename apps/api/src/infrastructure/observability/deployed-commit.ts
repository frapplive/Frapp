/**
 * The deployed git SHA, `DEPLOYED_GIT_COMMIT`: the deploy job's image build
 * stamps it into the image (`apps/api/Dockerfile`'s runner stage, #2506), and
 * the Cloud Run deploy sets it on each revision too (#5228).
 *
 * `RENDER_GIT_COMMIT` is the name it had while the API ran on Render, which
 * injected it (#5378). It is still read when the new name is unset. The deploy
 * also keeps setting the old name, because an image built from a commit before
 * the rename reads only that one, and a rollback to it must still verify. Both go in #7312.
 *
 * This is a platform env, not an Infisical secret — do not add a `GIT_SHA`
 * slug to invent a second home. Local and CI leave it unset, so `/health`
 * omits `commit` rather than guessing. Sentry `release` and source-map upload
 * use the same helper so classic map matching agrees with the event envelope.
 */
const DEPLOYED_GIT_COMMIT_ENV = 'DEPLOYED_GIT_COMMIT';
const LEGACY_RENDER_GIT_COMMIT_ENV = 'RENDER_GIT_COMMIT';

const GIT_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;

export function readDeployedCommit(
  env: NodeJS.Dict<string | undefined> = process.env,
): string | undefined {
  const raw = isSet(env[DEPLOYED_GIT_COMMIT_ENV])
    ? env[DEPLOYED_GIT_COMMIT_ENV]
    : env[LEGACY_RENDER_GIT_COMMIT_ENV];
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  return GIT_SHA_PATTERN.test(trimmed) ? trimmed : undefined;
}

/** An empty build arg (`ENV X=${X}` with no value) counts as unset. */
function isSet(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}
