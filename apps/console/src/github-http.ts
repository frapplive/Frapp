/**
 * What every request the console makes to GitHub's REST API shares: where it
 * goes, the version of the API it asks for, and how it names itself. One
 * place, so the three callers (sign-in, the public reads behind Health and
 * the App) cannot drift apart.
 */

export const GITHUB_API = "https://api.github.com";

/** GitHub asks every caller to name itself, and answers in the API version named here. */
export function githubHeaders(authorization?: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "frapp-console",
    ...(authorization ? { Authorization: authorization } : {}),
  };
}

/** The number at the end of an issue's API address (`…/issues/12`), or null. */
export function issueNumberAtEnd(url: string | null | undefined): number | null {
  const found = /\/issues\/(\d+)$/.exec(url ?? "");
  return found ? Number(found[1]) : null;
}
