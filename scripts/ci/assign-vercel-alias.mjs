#!/usr/bin/env node
// Point a hostname at a deployment this run just uploaded: the beta ring's
// web address after a production upload (#7339), and staging's two.
//
// The caller passes the id its upload step printed. There is no search by
// commit: "no deployment for this commit" would have to exit 0 or guess, and
// either leaves the hostname on the previous build with the job green.
//
// Env:
//   VERCEL_API_KEY        — required
//   VERCEL_DEPLOYMENT_ID  — required
//   VERCEL_ALIAS          — required (hostname only, e.g. beta.app.frapp.live)
//
// Exits 0 once the hostname is on that deployment, 1 otherwise.

import { requireEnv } from "./lib/env.mjs";
import { resilientFetch } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/**
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string} options.deploymentId
 * @param {string} options.alias
 * @param {typeof fetch} [options.fetchImpl]
 * @returns {Promise<string>} What happened, for the log. Throws when the
 *   hostname isn't on the deployment.
 */
export async function assignVercelAlias({ apiKey, deploymentId, alias, fetchImpl = resilientFetch }) {
  const url = `https://api.vercel.com/v2/deployments/${deploymentId}/aliases`;
  const headers = { Authorization: `Bearer ${apiKey}` };

  const listed = await fetchImpl(url, { headers });
  if (!listed.ok) throw new Error(`List aliases failed: HTTP ${listed.status}`);
  const { aliases } = await listed.json();
  if (Array.isArray(aliases) && aliases.some((row) => row?.alias === alias)) {
    return `${alias} already points at ${deploymentId}.`;
  }

  const assigned = await fetchImpl(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ alias }),
  });
  if (assigned.ok) return `Assigned ${alias} to ${deploymentId}.`;
  // Vercel's 409 here means this deployment already holds the alias.
  if (assigned.status === 409) return `${alias} is already on ${deploymentId} (HTTP 409).`;

  const detail = (await assigned.json().catch(() => null))?.error?.message;
  throw new Error(`Assign alias failed: HTTP ${assigned.status}${detail ? `: ${detail}` : ""}`);
}

async function main() {
  const message = await assignVercelAlias({
    apiKey: requireEnv("VERCEL_API_KEY"),
    deploymentId: requireEnv("VERCEL_DEPLOYMENT_ID"),
    alias: requireEnv("VERCEL_ALIAS"),
  });
  console.log(`✅ ${message}`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  });
}
