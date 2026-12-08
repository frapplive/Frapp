import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { callManager, inputCeiling, ManagerOff, NeverSent, type ManagerAnswer, type ManagerAsk, type ManagerModel } from "./manager/model.js";
import { costOf, PRICES_READ, UnpricedModel, usdText } from "./manager/prices.js";
import { fail, monthOf, monthSpend, OverCap, reserve, settle } from "./manager/spend.js";
import { loadManagerKey } from "./secrets.js";
import { tablesBackedUp } from "./backup.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import type { HealthData } from "../web/routes.js";


/**
 * The manager's hard $40 a month (#6877): the cap at its boundary, what a
 * reservation counts, the month it counts in, the off state, Health's line,
 * and that no prompt, answer or key is written anywhere.
 */

const NOW = new Date("2026-12-15T12:00:00Z");
const MODEL = "claude-sonnet-5-5";
/** $0.01 at Sonnet 5.5's $10 per million output tokens, with no input. */
const CENT = { model: MODEL, maxInputTokens: 0, maxOutputTokens: 1_000, reason: "test" };

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});
async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}

/** A settled call that cost exactly `usd`, asked at `at`. */
async function spent(db: Db, usd: string, at = NOW) {
  await db.query(
    "insert into console.manager_calls (asked_at, settled_at, model, state, reserved_usd, input_tokens, output_tokens, cost_usd, price_table, reason) values ($1, $1, $2, 'settled', $3::numeric, 0, 0, $3::numeric, $4, 'test')",
    [at, MODEL, usd, PRICES_READ],
  );
}
const rows = async (db: Db) => (await db.query<{ n: string | number }>("select count(*) as n from console.manager_calls")).rows[0]?.n;

describe("prices", () => {
  it("prices a known model exactly and throws for one with no price", () => {
    expect(costOf(MODEL, 1_000_000, 1_000_000)).toBe(12e9);
    expect(costOf("claude-haiku-5-5", 100_000, 0)).toBe(10_000_000);
    // Over 100,000 prompt tokens, Haiku 5.5's long-prompt prices apply to the whole request.
    expect(costOf("claude-haiku-5-5", 100_001, 1_000)).toBe(100_001 * 500 + 1_000 * 2_500);
    expect(() => costOf("claude-made-up-9", 1, 1)).toThrow(UnpricedModel);
    expect(() => costOf("toString", 1, 1)).toThrow(UnpricedModel);
    expect(usdText(1)).toBe("0.000000001");
    expect(usdText(40e9)).toBe("40.000000000");
  });

  it("refuses a reservation for a model with no price before writing anything", async () => {
    const db = await database();
    await expect(reserve(db, { ...CENT, model: "claude-made-up-9" }, NOW)).rejects.toThrow(UnpricedModel);
    expect(Number(await rows(db))).toBe(0);
  });
});

describe("the cap", () => {
  it("allows a call that reaches $40 exactly and refuses one that would pass it, writing no row", async () => {
    const db = await database();
    await spent(db, "39.99");
    await expect(reserve(db, { ...CENT, maxOutputTokens: 2_000 }, NOW)).rejects.toThrow(OverCap);
    expect(Number(await rows(db))).toBe(1);
    const allowed = await reserve(db, CENT, NOW);
    expect(allowed.reservedNanos).toBe(10_000_000);
    expect(Number(await rows(db))).toBe(2);
    // Now at $40.00: not one more token of output.
    await expect(reserve(db, { ...CENT, maxOutputTokens: 1 }, NOW)).rejects.toThrow(OverCap);
  });

  // PGlite has one connection and runs transactions one after another, so this
  // proves the sum-then-insert is one step, not that the advisory lock holds
  // on the machine's pool of five; the lock is what makes it so there.
  it("counts an open reservation, and lets exactly one of two calls at the edge through", async () => {
    const db = await database();
    await spent(db, "39.98");
    await reserve(db, CENT, NOW);
    await expect(reserve(db, { ...CENT, maxOutputTokens: 1_001 }, NOW)).rejects.toThrow(OverCap);
    const both = await Promise.allSettled([reserve(db, CENT, NOW), reserve(db, CENT, NOW)]);
    expect(both.filter((one) => one.status === "fulfilled")).toHaveLength(1);
    expect(both.filter((one) => one.status === "rejected" && one.reason instanceof OverCap)).toHaveLength(1);
  });

  it("takes the spend lock before it sums the month, inside the transaction that inserts", async () => {
    const db = await database();
    const seen: string[] = [];
    const watched: Db = {
      ...db,
      transaction: (work) =>
        db.transaction((tx) =>
          work({
            ...tx,
            query: (text, params) => {
              seen.push(text.split(" ").slice(0, 2).join(" "));
              return tx.query(text, params);
            },
          }),
        ),
    };
    await reserve(watched, CENT, NOW);
    expect(seen).toEqual(["select pg_advisory_xact_lock($1::bigint)", "select coalesce(sum(coalesce(cost_usd,", "insert into"]);
  });

  it("counts months in UTC whatever zone the machine is in", () => {
    // Node reads the zone from this variable each time it changes; a test-only setting, not configuration.
    const env: Record<string, string | undefined> = process.env;
    const ZONE = "TZ";
    const zone = env[ZONE];
    env[ZONE] = "America/New_York";
    try {
      // 03:00 UTC on December 1 is still November 30 in New York.
      expect(monthOf(new Date("2026-12-01T03:00:00Z")).from.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    } finally {
      if (zone === undefined) delete env[ZONE];
      else env[ZONE] = zone;
    }
  });

  it("starts again each calendar month in UTC", async () => {
    const db = await database();
    await spent(db, "40", new Date("2026-11-30T23:59:59Z"));
    expect(monthOf(new Date("2026-12-01T00:00:00Z")).from.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(monthOf(new Date("2026-12-31T23:59:59Z")).to.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    await expect(reserve(db, CENT, new Date("2026-11-30T23:59:59Z"))).rejects.toThrow(OverCap);
    await reserve(db, CENT, new Date("2026-12-01T00:00:00Z"));
    expect(await monthSpend(db, NOW)).toEqual({ spentUsd: 0.01, spentCents: 1, calls: 1 });
  });

  it("settles at the real cost, keeps the worst case for a call that may have been sent, and gives back one that never left", async () => {
    const db = await database();
    const a = await reserve(db, { ...CENT, maxInputTokens: 10_000, maxOutputTokens: 10_000 }, NOW);
    await settle(db, a, { inputTokens: 1_000, outputTokens: 500 }, NOW);
    const b = await reserve(db, CENT, NOW);
    await fail(db, b, { sent: true }, NOW);
    const c = await reserve(db, CENT, NOW);
    await fail(db, c, { sent: false }, NOW);
    const { rows: stored } = await db.query<{ state: string; cost_usd: string }>("select state, cost_usd::text from console.manager_calls order by id");
    expect(stored).toEqual([
      { state: "settled", cost_usd: "0.007000000" },
      { state: "failed", cost_usd: "0.010000000" },
      { state: "failed", cost_usd: "0.000000000" },
    ]);
    // A settled call is not settled twice, and one given back is not counted as a call.
    await settle(db, b, { inputTokens: 0, outputTokens: 0 }, NOW);
    expect(await monthSpend(db, NOW)).toEqual({ spentUsd: 0.017, spentCents: 1, calls: 2 });
  });
});

/** A model that answers with what it was given, or throws. */
function fakeModel(answer: (ask: ManagerAsk, key: string) => ManagerAnswer | Error): ManagerModel & { asked: number } {
  const model = {
    asked: 0,
    complete(ask: ManagerAsk, key: string) {
      model.asked += 1;
      const result = answer(ask, key);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  };
  return model;
}
const ASK: ManagerAsk = { model: MODEL, system: "You suggest what to do next.", prompt: "The board.", maxOutputTokens: 500 };

describe("callManager", () => {
  it("is off with no key: it refuses before reserving and never asks the model", async () => {
    const db = await database();
    const model = fakeModel(() => ({ text: "", inputTokens: 0, outputTokens: 0 }));
    for (const key of [null, ""]) await expect(callManager({ db, key, model, ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow(ManagerOff);
    expect(model.asked).toBe(0);
    expect(Number(await rows(db))).toBe(0);
  });

  it("refuses at the cap without asking the model", async () => {
    const db = await database();
    await spent(db, "40");
    const model = fakeModel(() => ({ text: "", inputTokens: 0, outputTokens: 0 }));
    await expect(callManager({ db, key: "k", model, ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow(OverCap);
    expect(model.asked).toBe(0);
  });

  it("reserves the prompt's ceiling, then settles at what the model reports", async () => {
    const db = await database();
    const model = fakeModel(() => ({ text: "Start a plan.", inputTokens: 40, outputTokens: 12 }));
    const answer = await callManager({ db, key: "k", model, ask: ASK, reason: "idle_account", now: () => NOW });
    expect(answer.text).toBe("Start a plan.");
    const { rows: stored } = await db.query<Record<string, unknown>>("select state, reserved_usd::text, cost_usd::text, input_tokens, output_tokens, reason, price_table from console.manager_calls");
    expect(stored).toEqual([
      {
        state: "settled",
        reserved_usd: usdText(costOf(MODEL, inputCeiling(ASK), 500)),
        cost_usd: usdText(costOf(MODEL, 40, 12)),
        input_tokens: 40,
        output_tokens: 12,
        reason: "idle_account",
        price_table: PRICES_READ,
      },
    ]);
  });

  it("fails the reservation when the model throws, keeping it unless the request never left", async () => {
    const db = await database();
    await expect(callManager({ db, key: "k", model: fakeModel(() => new Error("timed out")), ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow("timed out");
    await expect(callManager({ db, key: "k", model: fakeModel(() => new NeverSent("no connection")), ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow("no connection");
    const { rows: stored } = await db.query<{ state: string; kept: boolean }>("select state, cost_usd = reserved_usd as kept from console.manager_calls order by id");
    expect(stored).toEqual([
      { state: "failed", kept: true },
      { state: "failed", kept: false },
    ]);
  });

  it("keeps an answer already paid for when its row cannot be settled, and the model's error when its row cannot be failed", async () => {
    const db = await database();
    // A database that takes the reservation and then refuses every later write.
    let writes = 0;
    const flaky: Db = {
      ...db,
      query: (text, params) => (/^update console\.manager_calls/.test(text) && ++writes > 0 ? Promise.reject(new Error("database gone")) : db.query(text, params)),
    };
    const answered = await callManager({ db: flaky, key: "k", model: fakeModel(() => ({ text: "kept", inputTokens: 1, outputTokens: 1 })), ask: ASK, reason: "test", now: () => NOW });
    expect(answered.text).toBe("kept");
    await expect(callManager({ db: flaky, key: "k", model: fakeModel(() => new Error("model said no")), ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow("model said no");
    // Both rows stay reserved at their worst case, which counts more, never less.
    const { rows: stored } = await db.query<{ state: string }>("select state from console.manager_calls");
    expect(stored.map((row) => row.state)).toEqual(["reserved", "reserved"]);
  });

  it("writes no prompt, answer or key to any table", async () => {
    const db = await database();
    const key = `sk-ant-api03-${"x".repeat(80)}`;
    const marker = "PROMPT-MARKER-6877";
    const model = fakeModel((_ask, given) => ({ text: `ANSWER-MARKER-6877 ${given}`, inputTokens: 10, outputTokens: 10 }));
    await callManager({ db, key, model, ask: { ...ASK, system: `${marker} ${key}`, prompt: `${marker} ${key}` }, reason: "test", now: () => NOW });
    await expect(callManager({ db, key, model: fakeModel(() => new Error(`refused ${key}`)), ask: ASK, reason: "test", now: () => NOW })).rejects.toThrow();
    const { rows: tables } = await db.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'console' and table_type = 'BASE TABLE'");
    expect(tables.map((table) => table.table_name)).toEqual(expect.arrayContaining(["manager_calls", "agent_calls", "agent_call_details", "audit_log"]));
    for (const { table_name } of tables) {
      const { rows: all } = await db.query<{ row: string }>(`select t::text as row from console."${table_name}" t`);
      for (const { row } of all) {
        expect(row).not.toContain(key);
        expect(row).not.toContain("sk-ant-");
        expect(row).not.toContain("MARKER-6877");
      }
    }
  });
});

describe("the manager's key", () => {
  const local = { DATABASE_URL: "postgres://localhost/console", SUPABASE_PUBLISHABLE_KEY: "sb" };
  const offline = (() => Promise.reject(new Error("a developer's machine is never sent to Google"))) as typeof fetch;

  it("comes from the environment on a developer's machine, and is none when unset or empty", async () => {
    expect(await loadManagerKey({ projectId: "p", env: local, fetchImpl: offline })).toBeNull();
    expect(await loadManagerKey({ projectId: "p", env: { ...local, MANAGER_ANTHROPIC_API_KEY: "" }, fetchImpl: offline })).toBeNull();
    expect(await loadManagerKey({ projectId: "p", env: { ...local, MANAGER_ANTHROPIC_API_KEY: "k" }, fetchImpl: offline })).toBe("k");
    // The member API's name is not the manager's.
    expect(await loadManagerKey({ projectId: "p", env: { ...local, ANTHROPIC_API_KEY: "k" }, fetchImpl: offline })).toBeNull();
  });

  it("comes from Secret Manager on the machine, reads as none when missing, and throws when Secret Manager fails", async () => {
    const secretManager = (status: number) =>
      ((input: string | URL | Request) => {
        const url = String(input);
        if (url.startsWith("http://metadata")) return Promise.resolve(Response.json({ access_token: "t" }));
        if (!url.includes("/secrets/MANAGER_ANTHROPIC_API_KEY/")) return Promise.resolve(new Response("{}", { status: 404 }));
        if (status !== 200) return Promise.resolve(new Response("{}", { status }));
        return Promise.resolve(Response.json({ payload: { data: Buffer.from("the-key").toString("base64") } }));
      }) as typeof fetch;
    expect(await loadManagerKey({ projectId: "p", env: {}, fetchImpl: secretManager(200) })).toBe("the-key");
    expect(await loadManagerKey({ projectId: "p", env: {}, fetchImpl: secretManager(404) })).toBeNull();
    await expect(loadManagerKey({ projectId: "p", env: {}, fetchImpl: secretManager(500) })).rejects.toThrow("Secret Manager answered HTTP 500");
  });
});

describe("Health's manager line", () => {
  const health = async (r: Running) => {
    const browser = r.browser();
    await browser.signIn(OWNER);
    return linesOf(await (await browser.get("/health.json")).text());
  };
  const linesOf = (body: string) => (JSON.parse(body) as HealthData).console.lines.map((line) => `${line.label} ${line.value}`).join(" · ");
  const meterOf = async (r: Running) => {
    const browser = r.browser();
    await browser.signIn(OWNER);
    return ((await (await browser.get("/health.json")).json()) as HealthData).console.lines.find((line) => line.label === "Manager")?.meter;
  };

  it("says off with no key stored, and why when the key could not be read", async () => {
    running = await start({ now: () => NOW });
    expect(await health(running)).toContain("Manager Off (no key stored)");
    await running.stop();
    running = await start({ now: () => NOW, manager: () => ({ on: false, blocked: "Secret Manager answered HTTP 403 for MANAGER_ANTHROPIC_API_KEY in p." }) });
    expect(await health(running)).toContain("Manager Off: Secret Manager answered HTTP 403 for MANAGER_ANTHROPIC_API_KEY");
  });

  it("shows this month's spend against the cap with a key, and marks the cap", async () => {
    const db = await database();
    running = await start({ db, now: () => NOW, manager: () => ({ on: true, blocked: null }) });
    expect(await health(running)).toContain("Manager $0.00 of $40 this month · 0 calls");
    await spent(db, "12.345");
    await spent(db, "40", new Date("2026-11-02T00:00:00Z"));
    expect(await health(running)).toContain("Manager $12.34 of $40 this month · 1 call");
    // The meter under the words: the spend against the cap, in cents.
    expect(await meterOf(running)).toEqual({ used: 1234, of: 4000, said: "$12.34 of the $40 monthly cap spent" });
    await spent(db, "27.655");
    expect(await health(running)).toContain("Manager At the cap: $40.00 of $40 this month · 2 calls");
    expect(await meterOf(running)).toMatchObject({ used: 4000, of: 4000 });
  });

  it("shows whole cents exactly, where floating point would lose one", async () => {
    const db = await database();
    running = await start({ db, now: () => NOW, manager: () => ({ on: true, blocked: null }) });
    await spent(db, "0.29");
    expect(await health(running)).toContain("Manager $0.29 of $40 this month · 1 call");
  });

  it("says a refused read beside the spend while a key read before is still held", async () => {
    const db = await database();
    running = await start({ db, now: () => NOW, manager: () => ({ on: true, blocked: "Secret Manager answered HTTP 403 for MANAGER_ANTHROPIC_API_KEY in p." }) });
    expect(await health(running)).toContain("Manager $0.00 of $40 this month · 0 calls. Can't re-read the key, still using the one read before: Secret Manager answered HTTP 403");
  });
});

describe("backups", () => {
  it("keep the manager's calls, the record the cap is summed from", async () => {
    const db = await database();
    expect(await tablesBackedUp(db)).toContain("manager_calls");
  });
});
