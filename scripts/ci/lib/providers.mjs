// Thin HTTP wrappers around the Vercel deployment-listing API,
// plus the readers and state vocabulary for the Vercel rows they return. The
// wrappers accept an injectable `fetchImpl` so tests can replay canned responses.

const VERCEL_DEPLOYMENTS_URL = (projectId, until, { teamId, limit = 20 } = {}) =>
  `https://api.vercel.com/v6/deployments?projectId=${projectId}&limit=${limit}` +
  (teamId ? `&teamId=${encodeURIComponent(teamId)}` : "") +
  (until ? `&until=${until}` : "");

/**
 * `fetch` a URL, throw on a non-2xx, return the parsed JSON body.
 *
 * This was three near-identical copies (a Render deploys reader, since
 * removed with Render in #5228, `fetchVercelDeployments` below, and
 * `production-guardrails.mjs`'s `readJson`), differing only in the
 * error-message template (#1351). `what`
 * supplies that template's subject so the thrown message still names what
 * failed to read, without each call site re-writing the ok-check.
 */
export async function fetchJson({ url, headers, what, fetchImpl = fetch }) {
  const response = await fetchImpl(url, { headers });
  if (!response.ok) {
    throw new Error(`${what} returned HTTP ${response.status}`);
  }
  return response.json();
}

export async function fetchVercelDeployments({ apiKey, projectId, until, teamId, limit, fetchImpl = fetch }) {
  return fetchJson({
    url: VERCEL_DEPLOYMENTS_URL(projectId, until, { teamId, limit }),
    headers: { Authorization: `Bearer ${apiKey}` },
    what: `Vercel API for project ${projectId}`,
    fetchImpl,
  });
}

/** Vercel's list rows carry `created` (epoch ms); some historical/test
 *  shapes carry `createdAt` (ISO). Shared so the pager and every caller that
 *  sorts or cuts off deployments agree on which field wins. */
export function vercelDeploymentCreatedAt(deployment) {
  return new Date(deployment?.createdAt ?? deployment?.created ?? 0).getTime();
}

/** A deployment's state. Vercel reports it under two names (docs read
 *  2026-09-30): its list-deployments schema requires `readyState` and also
 *  returns an optional `state` with the same values, and the single-deployment
 *  endpoint `deploy-vercel.mjs` polls (`GET /v13/deployments/:id`) returns
 *  `readyState` and no `state` at all, so there the fallback is the whole read.
 *  Neither is documented as legacy, and fixtures here carry either spelling,
 *  so read `state` and fall back to `readyState`. That is the order four of
 *  the five copies this replaced used (#1778); `production-release-pin.mjs`
 *  read `readyState` first, which differs only for a row whose two fields
 *  disagree, and none has been seen.
 *  Shared for the same reason as `vercelDeploymentCreatedAt`: an API change
 *  should be one edit, not one per caller. */
export function vercelDeploymentState(deployment) {
  return deployment?.state ?? deployment?.readyState;
}

// Terminal deployment states. A caller decides what each means for it:
// `deploy-vercel.mjs` fails a deployment it created on CANCELED.
export const VERCEL_TERMINAL_SUCCESS_STATES = new Set(["READY"]);
export const VERCEL_TERMINAL_FAILURE_STATES = new Set(["ERROR"]);
// Neither a successful build nor a build failure: Vercel produced no deployed
// output, without erroring.
export const VERCEL_NEUTRAL_TERMINAL_STATES = new Set(["CANCELED"]);
