/**
 * The console tests a silent account by itself (#7347, step 1).
 *
 * An account stops being chosen once a start in it goes untaken (starts.ts `isSilent`, #7087), and only a check-in from the
 * account clears that. When the account went silent because it hit its usage limit and nothing of it was paused mid-work, no
 * session is left to check in after the reset, and the queue's waiting rows stayed put for up to a day (rows 57 and 58,
 * 2026-12-07). Here the console sends such an account a test start, on the rule in starts.ts `nextTest`: at a known reset, else
 * every WAKE_TEST_MINUTES, and never while an earlier test may still check in. The test's check-in clears the silence, and that
 * check-in already nudges the queue (http/server.ts), which then starts what waits.
 */
import { audit } from "./audit.js";
import type { Db } from "./db.js";
import { NotStarted, testDue, type Account, type Starts } from "./starts.js";

/** How often the runner looks for an account to test. */
export const WAKE_TICK_MS = 300_000;

/** The accounts the console tests now: the one rule is starts.ts `testDue`. */
export const dueTests = (accounts: readonly Account[], now: Date): Account[] => accounts.filter((account) => testDue(account, now));

/**
 * Sends a test start to each account that is due, as the account's own person, with an audit row saying the console sent it.
 * A refused test is logged and left: one Anthropic refused is a row, so the next try waits WAKE_TEST_MINUTES; one the console
 * refused (no room this hour) is tried again on the next tick. Answers the starts it made.
 */
export async function sendDueTests({ db, starts, now = new Date(), log = (line: string) => console.log(line) }: { db: Db; starts: Starts; now?: Date; log?: (line: string) => void }): Promise<number[]> {
  const made: number[] = [];
  for (const account of dueTests(await starts.accounts(), now)) {
    const by = { githubId: account.githubId, login: account.login };
    try {
      const started = await starts.start({ kind: "test", issue: null, account: { githubId: account.githubId, label: account.label }, by });
      await audit(db, "agent_started", by, { start: started.id, kind: "test", account: started.account, by_console: true });
      log(JSON.stringify({ event: "wake_test_sent", start: started.id, account: account.label }));
      made.push(started.id);
    } catch (error) {
      if (!(error instanceof NotStarted)) throw error;
      log(JSON.stringify({ event: "wake_test_failed", account: account.label, reason: error.code, words: error.message.slice(0, 200) }));
    }
  }
  return made;
}
