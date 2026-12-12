import { afterEach, describe, expect, it } from "vitest";

import { PRESS_GIVE_UP_MS } from "../web/routes.js";
import { newOnce } from "./once.js";
import { PENDING_GIVEN_UP_MS } from "./tool-keys.js";
import { OWNER, start, STRANGER, testDatabase, type Running } from "./testing/harness.js";

/**
 * A press's one-time value over HTTP (#7787): a React page's write answered 200 JSON is done, so the same press again
 * is answered "already sent" and never runs twice; and `GET /once.json` tells a press whose answer was slow or lost
 * where its value stands, for its own person only.
 */

const NOON = new Date("2026-12-12T03:00:00Z");

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const HOLD_ONLY = [
  { label: "Hold", effect: "Starts nothing.", recommended: true, builds: false },
  { label: "Drop", effect: "Starts nothing either.", recommended: false, builds: false },
];

async function desk() {
  const db = await testDatabase();
  let at = NOON;
  running = await start({ db, now: () => at, allowlist: [OWNER, STRANGER] });
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason, created_at) values (1, $1, $2, 'Account A', 'Hold it?', $3::jsonb, 'Why.', $4) returning id",
    [OWNER.id, OWNER.login, JSON.stringify(HOLD_ONLY), NOON],
  );
  const card = Number(rows[0]?.id);
  const signedIn = async (account: typeof OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    const csrf = await browser.csrf();
    const origin = (running as Running).origin;
    return {
      write: async (path: string, once: string, fields: Record<string, string> = {}) => {
        const response = await browser.post(path, { csrf, once, ...fields }, { Origin: origin, Accept: "application/json" });
        return { status: response.status, body: (await response.json()) as Record<string, unknown> };
      },
      state: async (value: string) => (await (await browser.get(`/once.json?value=${encodeURIComponent(value)}`)).json()) as { state: string },
    };
  };
  return { db, card, signedIn, later: (ms: number) => (at = new Date(NOON.getTime() + ms)) };
}

describe("a press's one-time value over HTTP (#7787)", () => {
  it("settles a 200 JSON write as done: the same press again is answered already sent, not run twice", async () => {
    const { card, signedIn } = await desk();
    const owner = await signedIn(OWNER);
    const once = newOnce();
    const first = await owner.write(`/cards/${card}/answer`, once, { option: "1" });
    expect(first.status).toBe(200);
    expect(first.body.problem).toBeUndefined();
    expect(await owner.state(once)).toEqual({ state: "done" });
    // The same press again (a Retry after its answer was lost) is told it was done, and says nowhere to go.
    const again = await owner.write(`/cards/${card}/answer`, once, { option: "2" });
    expect(again).toEqual({ status: 200, body: { again: true } });
  });

  it("frees a refused press, so it reads none and a Retry really sends", async () => {
    const { signedIn } = await desk();
    const owner = await signedIn(OWNER);
    const once = newOnce();
    const refused = await owner.write("/cards/999999/answer", once, { option: "1" });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect(await owner.state(once)).toEqual({ state: "none" });
  });

  it("answers a value's state for its own person only, and a value never sent as none", async () => {
    const { card, signedIn } = await desk();
    const owner = await signedIn(OWNER);
    const stranger = await signedIn(STRANGER);
    const once = newOnce();
    await owner.write(`/cards/${card}/answer`, once, { option: "1" });
    expect(await owner.state(once)).toEqual({ state: "done" });
    expect(await stranger.state(once)).toEqual({ state: "none" });
    expect(await owner.state(newOnce())).toEqual({ state: "none" });
    expect(await owner.state("not a value")).toEqual({ state: "none" });
  });

  it("gives up on a pending value at the moment a press does (web/kit/press.tsx), so the two never disagree", () => {
    expect(PRESS_GIVE_UP_MS).toBe(PENDING_GIVEN_UP_MS);
  });

  it("reads a value still pending past two minutes as unknown", async () => {
    const { db, signedIn, later } = await desk();
    const owner = await signedIn(OWNER);
    const once = newOnce();
    await db.query("insert into console.form_once (github_id, value, state, created_at) values ($1, $2, 'pending', $3)", [OWNER.id, once, NOON]);
    expect(await owner.state(once)).toEqual({ state: "pending" });
    later(PENDING_GIVEN_UP_MS + 1);
    expect(await owner.state(once)).toEqual({ state: "unknown" });
  });
});
