// The private docs pages that scripts name, as `frapp-internal/<page>.mdx`.
//
// Runbooks live in the private repository `frapplive/frapp-internal` (#8563).
// Gates, alert bodies and migration tooling point operators at these pages, and
// no check here can open them, so each path is written once: moving a page there
// is one edit here plus the lines a grep for its old path finds.

const PRIVATE_REPO = "frapp-internal/";

/** Reconciling a foreign migration row: a version the database holds and the repo doesn't. */
export const FOREIGN_MIGRATION_ROW =
  "frapp-internal/database/unknown-migration.mdx";

/** `--include-all`: a migration that sorts before the newest one applied. */
export const INCLUDE_ALL = "frapp-internal/database/include-all.mdx";

/** Choosing between a forward fix, undoing a migration and restoring a backup. */
export const ROLLBACK_PLAYBOOK = "frapp-internal/database/when-to-roll-back.mdx";

/** What to do when the backup job fails. */
export const BACKUP_JOB_FAILED =
  "frapp-internal/database/backup-job-failed.mdx";

/** What a failed deploy leaves behind, step by step. */
export const DEPLOY_ALERTS = "frapp-internal/alerts/deploy-alerts.mdx";

/** The escalation rule every alert body links to. */
export const ALERT_ESCALATION = "frapp-internal/alerts/who-gets-paged.mdx";

/** The npm audit gate's policy. */
export const NPM_AUDIT_GATE =
  "frapp-internal/security-fixes/npm-audit-gate.mdx";

/** What to do when the npm audit gate goes red. */
export const NPM_AUDIT_FAILING =
  "frapp-internal/security-fixes/npm-audit-failing.mdx";

/** The page's address, for a message that is read as a link. Opens only for people in the private repository. */
export function privateDocUrl(page) {
  return `https://github.com/frapplive/frapp-internal/blob/main/${page.slice(PRIVATE_REPO.length)}`;
}
