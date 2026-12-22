// Reads a record kept as an Actions artifact, such as the desktop release's
// signed production builds (plan-desktop-release.mjs, desktop-production.mjs).
//
// Only an artifact uploaded by a run of this repository on `main` counts. A
// pull request's run can upload an artifact of any name, so without that check
// one could put its own files in front of a release.

import { GITHUB_API, githubHeaders } from "./github.mjs";
import { fetchWithRetry } from "./http.mjs";

/** True when `artifact` is live and was uploaded by this repository's own run on `main`. */
export function isTrustedArtifact(artifact, repositoryId) {
  const run = artifact?.workflow_run;
  return (
    artifact?.expired === false &&
    run?.head_branch === "main" &&
    String(run?.repository_id) === String(repositoryId) &&
    String(run?.head_repository_id) === String(repositoryId)
  );
}

/**
 * The newest live artifact named `name` that this repository's own run on `main` uploaded, or
 * null. Throws when the list can't be read.
 */
export async function trustedArtifact({ name, repository, repositoryId, token, fetchImpl = fetch, sleep }) {
  const url = `${GITHUB_API}/repos/${repository}/actions/artifacts?name=${encodeURIComponent(name)}&per_page=100`;
  const res = await fetchWithRetry(url, { headers: githubHeaders({ token }) }, { fetchImpl, sleep });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for the artifact list`);
  const body = await res.json();
  const trusted = (body.artifacts ?? []).filter((a) => a.name === name && isTrustedArtifact(a, repositoryId));
  trusted.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return trusted[0] ?? null;
}
