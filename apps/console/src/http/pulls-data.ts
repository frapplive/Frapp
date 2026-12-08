/**
 * The Pull requests page as the React page reads it (#7182, web/routes.ts
 * `PullsData`): the open pull requests in four tabs (src/work.ts
 * `pullGroups`), each row with every word it shows, and what its Fix button
 * is now (fixes.ts `fixViews`, with what came of a press, presses.ts).
 */

import { FIX_LABEL, FIXING_WORD, PULL_NOW_WORD, conflictsOf, pullNow, type FixJob, type PressNow, type PullNow } from "../facts.js";
import type { FixView } from "../fixes.js";
import { githubUrl } from "../github.js";
import { hrefOf, PULL_GROUPS, pullGroups, type PullBoard, type PullFacts, type PullGroup, type PullRow } from "../work.js";
import type { FixPress, PressChip, PullFix, PullsData, PullsRow, PullTab, StatusSymbol } from "../../web/routes.js";
import { ago, agoInline } from "./pages.js";
import { count } from "./text.js";

/** Each group's tab, as `?tab=` names it. */
const TAB_OF: Record<PullGroup, PullTab> = { ready_to_merge: "ready", merge_queue: "merge_queue", needs_fix: "needs_fix", open: "open" };

/** The symbol each state draws: its word is `PULL_NOW_WORD`'s. */
const PULL_NOW_SYMBOL: Record<PullNow, StatusSymbol> = { ready_to_merge: "ok", merge_queue: "wt", needs_fix: "bad", open: "wt", draft: "dr", merged: "mg", closed: "off" };

/** What an empty tab says. Ready to merge says whether anything is open at all. */
const EMPTY: Record<Exclude<PullGroup, "ready_to_merge">, string> = {
  merge_queue: "None is in the merge queue.",
  needs_fix: "None needs a fix.",
  open: "No other pull request is open.",
};

/** The check runs on its newest commit, in a few words, for the Checks column; its page says the same in a row of its own. */
export function checksWords(facts: PullFacts | null): PullsRow["checks"] {
  const checks = facts?.checks;
  if (!checks) return { words: facts ? "Not read" : "", tone: "fa" };
  if (checks.failed > 0) return { words: `${count(checks.failed)} of ${count(checks.total)} failed`, tone: "bad" };
  if (checks.running > 0) return { words: `${count(checks.passed)} of ${count(checks.total)}, running`, tone: "" };
  if (checks.total === 0) return { words: "Not started", tone: "fa" };
  return { words: `${count(checks.passed)} of ${count(checks.total)}`, tone: "" };
}

export const REVIEW_WORD: Record<NonNullable<PullFacts["review"]>, string> = { approved: "Approved", changes_requested: "Changes asked for", none: "None yet" };

/** What a fix view says in place of the conflict or the failed checks: the work under way, or who is on it. A press says itself, on its chip. */
const busyWords = (fix: NonNullable<FixView> | null): string | null => (fix?.kind === "fixing" ? FIXING_WORD[fix.job] : fix?.kind === "on" ? fix.words : null);

const press = (job: FixJob): FixPress => ({ label: FIX_LABEL[job], job });

/** Part 1's status (facts.ts `PressNow`) as the chip draws it. */
export const chipOf = (said: PressNow): PressChip => ({ words: said.words, symbol: said.symbol, href: said.href, open: said.open });

/** What a row ends with: the button, or a press's chip with the button back beside it once the fix has ended. Work someone else is doing is said in the Review column instead. */
function fixOf(fix: NonNullable<FixView> | null): PullFix {
  if (fix?.kind === "fix") return { kind: "button", press: press(fix.job) };
  if (fix?.kind === "pressed") return { kind: "press", chip: chipOf(fix.press), again: fix.again ? press(fix.job) : null };
  return null;
}

/** One open pull request's row. A fix under way, or another agent on it (#7052), takes the place of the conflict or the failed checks. */
export function pullsRow(pull: PullRow, now: Date, fix: NonNullable<FixView> | null): PullsRow {
  const facts = pull.facts;
  const stands = pullNow(pull);
  const busy = busyWords(fix);
  const conflicts = facts !== null && conflictsOf(facts);
  // Changes asked for still leads, since it waits on a person whatever an agent does.
  const review: PullsRow["review"] =
    facts?.review === "changes_requested"
      ? { words: REVIEW_WORD.changes_requested, tone: "bad" }
      : busy
        ? { words: busy, tone: "" }
        : conflicts
          ? { words: `Conflicts with ${facts.baseRef ?? "main"}`, tone: "bad" }
          : facts?.review === "approved"
            ? { words: REVIEW_WORD.approved, tone: "" }
            : { words: facts ? (facts.review ? REVIEW_WORD.none : "Not read") : "", tone: "fa" };
  const reasons = busy ? [busy, ...stands.reasons.filter((reason) => reason === REVIEW_WORD.changes_requested)] : stands.reasons;
  const mark: { symbol: StatusSymbol; word: string } =
    fix?.kind === "pressed"
      ? { symbol: fix.press.symbol, word: fix.press.words }
      : fix?.kind === "fixing"
        ? { symbol: "run", word: busy ?? "" }
        : { symbol: PULL_NOW_SYMBOL[stands.state], word: PULL_NOW_WORD[stands.state] };
  return {
    number: pull.number,
    title: pull.title,
    href: hrefOf({ isPull: true, number: pull.number }),
    githubHref: githubUrl(pull.number, true),
    ...mark,
    why: reasons.length ? reasons.join(". ") : null,
    checks: checksWords(facts),
    review,
    changes: facts ? { added: `+${count(facts.additions)}`, removed: `−${count(facts.deletions)}` } : null,
    askedBy: pull.askedBy,
    changed: ago(pull.changedAt, now),
    fix: fixOf(fix),
  };
}

/** `GET /pulls.json`: every open pull request in its tab, from the board and its rows' fix views (server.ts `fixesWithPresses`). */
export function pullsData(board: PullBoard, now: Date, fixes: ReadonlyMap<number, NonNullable<FixView>>): PullsData {
  const groups = pullGroups(board);
  const anyOpen = board.open.length + board.drafts.length > 0;
  return {
    copied: board.copied,
    synced: board.readAt ? `Copied from GitHub ${agoInline(board.readAt, now)}` : "Not copied from GitHub yet",
    tabs: PULL_GROUPS.map((group) => ({
      tab: TAB_OF[group],
      label: PULL_NOW_WORD[group],
      count: groups[group].length,
      empty: group === "ready_to_merge" ? (anyOpen ? "None is ready to merge." : "No pull request is open.") : EMPTY[group],
      rows: groups[group].map((pull) => pullsRow(pull, now, fixes.get(pull.number) ?? null)),
    })),
  };
}
