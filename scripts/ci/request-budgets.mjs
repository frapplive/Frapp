// Request budgets for the new look's moves (#7604): what a click may ask of
// the network before its content is there, held in `scripts/request-budgets.json`
// and walked by `apps/web/tests/visual/request-budget.spec.ts` (web) and the
// phone's render tests. The file only ratchets down.
//
// A move's key is `<app> <from> -> <to> (<visit>)`: its screens' names
// (`moveScreenFor`) and whether the second visit, inside the cache's 30 s,
// is the one counted. Each entry holds the counts recorded for it; one over
// the budget below names the issue that brings it down (#7607 for page
// requests, #7606 or #7607 for reads).

/** What a move may ask without an issue (`spec/behavior/observability.md`). */
export const MOVE_BUDGET = { pageRequests: 0, apiReads: 3 };

/** The key a measured move is filed under. */
export function moveKey({ app, from, to, visit }) {
  return `${app} ${from ?? "launch"} -> ${to} (${visit})`;
}

/**
 * Checks measured moves against the file. Returns one line per problem:
 * a move missing from the file, a count above what it holds (a regression),
 * one below it (the file must be lowered, so the gain is kept), and an entry
 * over the budget with no issue. `[]` is a pass.
 */
export function checkMoves(file, measured) {
  const problems = [];
  const moves = file.moves ?? {};
  for (const move of measured) {
    const key = moveKey(move);
    const held = moves[key];
    if (!held) {
      problems.push(
        `${key}: not in the budget file; add it with pageRequests ${move.pageRequests} and apiReads ${move.apiReads}`,
      );
      continue;
    }
    for (const count of ["pageRequests", "apiReads"]) {
      if (move[count] > held[count]) {
        problems.push(`${key}: ${count} went up from ${held[count]} to ${move[count]}`);
      } else if (move[count] < held[count]) {
        problems.push(`${key}: ${count} is ${move[count]} now; lower it to ${move[count]} in the budget file`);
      }
    }
  }
  for (const [key, held] of Object.entries(moves)) {
    const over =
      held.pageRequests > MOVE_BUDGET.pageRequests ||
      held.apiReads > MOVE_BUDGET.apiReads;
    if (over && !held.issue) {
      problems.push(`${key}: over the budget (${MOVE_BUDGET.pageRequests} page requests, ${MOVE_BUDGET.apiReads} reads) with no issue named`);
    }
  }
  return problems;
}

/**
 * The file with these moves written in, for a recording run
 * (`REQUEST_BUDGET_RECORD=1`): counts replaced, issues kept, an entry over
 * budget with no issue given the default one to triage.
 */
export function recordMoves(file, measured, defaultIssue) {
  const moves = { ...(file.moves ?? {}) };
  for (const move of measured) {
    const key = moveKey(move);
    const over =
      move.pageRequests > MOVE_BUDGET.pageRequests ||
      move.apiReads > MOVE_BUDGET.apiReads;
    const issue = moves[key]?.issue ?? (over ? defaultIssue : undefined);
    moves[key] = {
      pageRequests: move.pageRequests,
      apiReads: move.apiReads,
      ...(issue ? { issue } : {}),
    };
  }
  const sorted = Object.fromEntries(
    Object.entries(moves).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { ...file, moves: sorted };
}
