import type { Actor } from "../audit.js";

/**
 * Asks GitHub itself who a token belongs to. The allowlist is checked against
 * this answer, not against anything a browser or Supabase's user record says:
 * a person can edit their own profile data in Supabase, but not what GitHub
 * answers for their token.
 */
export async function githubAccount(providerToken: string, fetchImpl: typeof fetch = fetch): Promise<Actor> {
  const response = await fetchImpl("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${providerToken}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "frapp-console",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GitHub did not confirm the account (HTTP ${response.status}).`);
  const body = (await response.json()) as { id?: unknown; login?: unknown };
  if (!Number.isSafeInteger(body.id) || (body.id as number) <= 0 || typeof body.login !== "string" || !body.login) {
    throw new Error("GitHub's answer named no account.");
  }
  return { githubId: body.id as number, login: body.login };
}
