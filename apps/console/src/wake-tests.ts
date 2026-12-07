/**
 * The console tests a silent account by itself (#7347, step 1).
 *
 * An account stops being chosen once a start in it goes untaken (facts.ts `notPickingUp`, #7087), and only a check-in from the
 * account clears that. When the account went silent because it hit its usage limit and nothing of it was paused mid-work, no
 * session is left to check in after the reset, and the queue's waiting rows stayed put for up to a day (rows 57 and 58,
 * 2026-12-07). Here the console sends such an account a test start, on the rule in starts.ts `nextTest`. The test's check-in
 * clears the silence, and that check-in already nudges the queue (http/server.ts), which then starts what waits.
 */
import { audit } from "./audit.js";
import type { Db } from "./db.js";
import { NotStarted, testDue, WAKE_TICK_MINUTES, type Account, type Starts } from "./starts.js";

/** How often the runner looks for an account to test. */
export const WAKE_TICK_MS = WAKE_TICK_MINUTES * 60_000;

/** The accounts the console tests now: the one rule is starts.ts `testDue`. `allowed` leaves out a person no longer on the allowlist. */
export const dueTests = (accounts: readonly Account[], now: Date, allowed: (githubId: number) => boolean = () => true): Account[] =>
  accounts.filter((account) => allowed(account.githubId) && testDue(account, now));

const reasonOf = (error: unknown) => (error instanceof NotStarted ? { reason: error.code, words: error.message.slice(0, 200) } : { reason: "error", words: error instanceof Error ? error.message.slice(0, 200) : "unknown" });

/**
 * Sends a test start to each account that is due, as the account's own person, with an audit row saying the console sent it.
 * Each account is read again just before its test, since an earlier one's call to Anthropic can take seconds and a person's own
 * test or a check-in may land meanwhile. A refused test is logged and left: one Anthropic refused is a row, so the next try waits
 * WAKE_TEST_MINUTES; one the console refused (no room this hour) is tried again on the next tick. One account's failure does not
 * stop the rest. Answers the starts it made.
 */
export async function sendDueTests({
  db,
  starts,
  now = new Date(),
  allowed = () => true,
  log = (line: string) => console.log(line),
}: {
  db: Db;
  starts: Starts;
  now?: Date;
  allowed?: (githubId: number) => boolean;
  log?: (line: string) => void;
}): Promise<number[]> {
  const made: number[] = [];
  const same = (a: Pick<Account, "githubId" | "label">) => (b: Pick<Account, "githubId" | "label">) => a.githubId === b.githubId && a.label === b.label;
  for (const due of dueTests(await starts.accounts(), now, allowed)) {
    try {
      const account = (await starts.accounts()).find(same(due));
      if (!account || !dueTests([account], now, allowed).length) continue;
      const by = { githubId: account.githubId, login: account.login };
      const started = await starts.start({ kind: "test", issue: null, account: { githubId: account.githubId, label: account.label }, by });
      made.push(started.id);
      await audit(db, "agent_started", by, { start: started.id, kind: "test", account: started.account, by_console: true });
      log(JSON.stringify({ event: "wake_test_sent", start: started.id, account: account.label }));
    } catch (error) {
      log(JSON.stringify({ event: "wake_test_failed", account: due.label, ...reasonOf(error) }));
    }
  }
  return made;
}
