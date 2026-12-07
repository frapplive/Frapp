// What a merge queue ref says. GitHub builds one branch per queue entry,
// `gh-readonly-queue/<base>/pr-<number>-<base sha>`, and a run on it carries
// the ref with or without `refs/heads/`. Shared by pr-hold-guard.mjs (which PR
// a queue run checks for a hold) and ci-wake.mjs (which PR a failed queue run
// wakes), so the two can't parse the same ref differently.

/** The pull request a merge queue ref was built for, or null when the ref is not a queue ref. */
export function queuePullNumber(ref) {
  const match = /^(?:refs\/heads\/)?gh-readonly-queue\/.+\/pr-(\d+)-[0-9a-f]+$/i.exec(String(ref ?? ""));
  return match ? Number(match[1]) : null;
}
