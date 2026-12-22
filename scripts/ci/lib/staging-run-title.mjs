// The commit a Deploy staging run deployed, read back out of its title.
//
// Deploy staging runs on `workflow_run`, whose `head_sha` is `main`'s tip when
// it fired, not the commit it deployed, so `deploy-staging.yml` puts that
// commit in its `run-name`. The staging API watch reads it here.

// One 40-hex token standing alone, anywhere in the title.
const TITLE_SHA = /(?:^|\s)([0-9a-f]{40})(?=\s|$)/;

/** The commit in a Deploy staging run's title, or null. */
export function stagingRunSha(run) {
  const match = typeof run?.display_title === "string" ? TITLE_SHA.exec(run.display_title) : null;
  return match ? match[1] : null;
}
