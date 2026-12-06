/**
 * The jobs a fix start does on a pull request (#7052), and their words. A
 * leaf with no imports, so starts.ts and the pages can name a job without
 * importing fixes.ts, which imports them.
 */

export const FIX_JOBS = ["fix_conflicts", "fix_ci", "fix_both"] as const;
export type FixJob = (typeof FIX_JOBS)[number];

/** The button's words. */
export const FIX_LABEL: Record<FixJob, string> = { fix_conflicts: "Fix conflicts", fix_ci: "Fix CI", fix_both: "Fix conflicts and CI" };
/** What the row says while the started agent is at it. */
export const FIXING_WORD: Record<FixJob, string> = { fix_conflicts: "Fixing conflicts", fix_ci: "Fixing CI", fix_both: "Fixing conflicts and CI" };

export const isFixJob = (value: unknown): value is FixJob => typeof value === "string" && (FIX_JOBS as readonly string[]).includes(value);

/** "fixing conflicts": the words in the middle of a sentence (the notice line, a refusal, an issue's strip). */
export const fixingPhrase = (job: FixJob) => FIXING_WORD[job].replace(/^F/, "f");
