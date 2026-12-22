import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import { afterEach, describe, expect, it } from "vitest";

import { audit } from "./audit.js";
import { backUpIfDue, backupName, bucketStore, directoryStore, exportDatabase, lastBackupAt, restoreDatabase, tablesBackedUp } from "./backup.js";
import type { Db } from "./db.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import type { HealthData } from "../web/routes.js";


const open: Db[] = [];
const directories: string[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  for (const db of open.splice(0)) await db.close();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

async function database() {
  const db = await testDatabase();
  open.push(db);
  return db;
}
function directory() {
  const made = mkdtempSync(join(tmpdir(), "console-backup-"));
  directories.push(made);
  return made;
}

const auditRows = async (db: Db) =>
  (await db.query("select id, at, actor_github_id, actor_login, action, detail from console.audit_log order by id")).rows;

describe("a backup", () => {
  it("restores into an empty database as the same rows, and numbering carries on after them", async () => {
    const from = await database();
    await audit(from, "sign_in", { githubId: OWNER.id, login: OWNER.login }, { via: "github", n: 2, ok: true, none: null });
    await audit(from, "refused", null, { github_id: 4242 });
    await audit(from, "sign_out", { githubId: OWNER.id, login: "o'hara \"quoted\" \\ back\nslash" });
    const archive = await exportDatabase(from);
    expect(archive).toMatchObject({ tables: 22, rows: 3 });

    const into = await database();
    expect(await restoreDatabase(into, archive.body)).toEqual({ tables: 22, rows: 3 });
    expect(await auditRows(into)).toEqual(await auditRows(from));

    await audit(into, "after", null);
    const ids = (await auditRows(into)).map((row) => Number(row.id));
    expect(ids).toEqual([1, 2, 3, 4]);
  });

  it("restores a plan that was built, though its table comes before the start it names", async () => {
    const from = await database();
    const { rows: started } = await from.query<{ id: string | number }>(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome) values ($1, $2, 'Account A', 'build', 7, $1, $2, 'started') returning id",
      [OWNER.id, OWNER.login],
    );
    await from.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, state, build_start_id) values (7, 'The plan.', $1, $2, 'Account A', 'built', $3)", [OWNER.id, OWNER.login, started[0]?.id]);
    const archive = await exportDatabase(from);
    const into = await database();
    expect(await restoreDatabase(into, archive.body)).toEqual({ tables: 22, rows: 2 });
    const { rows } = await into.query<{ body: string; outcome: string }>("select p.body, s.outcome from console.agent_plans p join console.agent_starts s on s.id = p.build_start_id");
    expect(rows).toEqual([{ body: "The plan.", outcome: "started" }]);
  });

  it("restores an older copy after a migration added a column: the new column takes its default", async () => {
    const from = await database();
    await audit(from, "sign_in", null);
    const archive = await exportDatabase(from);

    // The release that restores is newer than the one that made the copy.
    const into = await database();
    await into.exec("alter table console.audit_log add column source text not null default 'web'");
    await into.exec("alter table console.audit_log add column action_upper text generated always as (upper(action)) stored");
    expect(await restoreDatabase(into, archive.body)).toEqual({ tables: 22, rows: 1 });
    const { rows } = await into.query("select action, source, action_upper from console.audit_log");
    expect(rows).toEqual([{ action: "sign_in", source: "web", action_upper: "SIGN_IN" }]);
  });

  it("restores a newer copy's rows without a column this release no longer has", async () => {
    const from = await database();
    await from.exec("alter table console.audit_log add column gone text");
    await audit(from, "sign_in", null);
    const archive = await exportDatabase(from);
    const into = await database();
    expect(await restoreDatabase(into, archive.body)).toEqual({ tables: 22, rows: 1 });
  });

  it("restores a copy made before 0059 without the Stitch tables and review starts it dropped (#8328)", async () => {
    const from = await database();
    await from.query(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome) values ($1, $2, 'Account A', 'build', 7, $1, $2, 'started')",
      [OWNER.id, OWNER.login],
    );
    const [header, ...lines] = gunzipSync((await exportDatabase(from)).body).toString("utf8").split("\n").filter(Boolean);
    const older = JSON.parse(header ?? "{}") as { tables: string[] };
    older.tables.push("stitch_reviews");
    const build = lines.map((line) => JSON.parse(line) as { table: string; row: Record<string, unknown> }).find((line) => line.table === "agent_starts");
    const review = JSON.stringify({ table: "agent_starts", row: { ...build?.row, id: 99, kind: "review" } });
    const stitched = JSON.stringify({ table: "stitch_reviews", row: { id: 1, pull: 70, lane: "core" } });
    const into = await database();
    expect(await restoreDatabase(into, gzipSync([JSON.stringify(older), ...lines, review, stitched].join("\n") + "\n"))).toEqual({ tables: 22, rows: 1 });
    expect((await into.query("select kind from console.agent_starts")).rows).toEqual([{ kind: "build" }]);
  });

  it("refuses to build a copy of tables too large for memory, before reading a row", async () => {
    const db = await database();
    await audit(db, "sign_in", null);
    await expect(exportDatabase(db, new Date(), 1)).rejects.toThrow("more than a copy built in memory allows");
  });

  it("restores a backup with no rows, and the first row after it is numbered 1", async () => {
    const into = await database();
    await restoreDatabase(into, (await exportDatabase(await database())).body);
    await audit(into, "first", null);
    expect((await auditRows(into)).map((row) => Number(row.id))).toEqual([1]);
  });

  it("covers every table of the console's schema but sessions and the copy of GitHub, so a new table is never forgotten", async () => {
    const db = await database();
    const { rows } = await db.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'console' and table_type = 'BASE TABLE'",
    );
    const all = rows.map((row) => row.table_name).sort();
    expect(all).toContain("sessions");
    // A table added later is backed up unless it is named here, with its reason, in backup.ts.
    const leftOut = ["sessions", "github_items", "github_pulls", "github_sync", "github_deliveries", "agent_tokens", "agent_sessions", "agent_calls", "agent_call_details", "agent_start_addresses", "stalls", "included_sweeps", "sentry_errors", "sentry_sync", "tool_keys", "form_once", "hub_reads", "uptime_checks", "provider_keys", "speed_windows", "speed_summaries", "speed_reads", "api_speed_minutes", "api_speed_hours", "api_speed_callers", "api_load_minutes", "api_load_hours", "api_load_reads", "item_now", "account_meters", "account_meter_readings", "db_egress_days"];
    for (const table of leftOut) expect(all).toContain(table);
    expect(await tablesBackedUp(db)).toEqual(all.filter((table) => !leftOut.includes(table)));
  });

  it("holds no session: a copy of the backup signs nobody in", async () => {
    running = await start();
    await running.browser().signIn(OWNER);
    const text = gunzipSync((await exportDatabase(running.db)).body).toString("utf8");
    expect(text).toContain('"action":"sign_in"');
    expect(text).not.toContain("csrf_token");
    expect(text).not.toContain("id_hash");
  });

  it("refuses to restore over rows, and leaves them as they were", async () => {
    const from = await database();
    await audit(from, "sign_in", null);
    const archive = await exportDatabase(from);
    const into = await database();
    await audit(into, "already_here", null);
    await expect(restoreDatabase(into, archive.body)).rejects.toThrow("console.audit_log already holds rows");
    expect((await auditRows(into)).map((row) => row.action)).toEqual(["already_here"]);
  });

  it("restores all of a backup or none of it", async () => {
    const good = JSON.stringify({ table: "audit_log", row: { id: 1, at: "2026-12-04T00:00:00Z", action: "kept", detail: {} } });
    const bad = JSON.stringify({ table: "audit_log", row: { id: 2, at: "2026-12-04T00:00:00Z", action: null, detail: {} } });
    const header = JSON.stringify({ format: 1, schema: "console", at: "2026-12-04T00:00:00Z", tables: ["audit_log"] });
    const into = await database();
    await expect(restoreDatabase(into, gzipSync(`${header}\n${good}\n${bad}\n`))).rejects.toThrow();
    expect(await auditRows(into)).toEqual([]);
  });

  it("refuses a file that is not a console backup, and a backup of a table this version does not have", async () => {
    const into = await database();
    await expect(restoreDatabase(into, gzipSync('{"format":9}\n'))).rejects.toThrow("not a console backup");
    const header = JSON.stringify({ format: 1, schema: "console", at: "2026-12-04T00:00:00Z", tables: ["gone"] });
    await expect(restoreDatabase(into, gzipSync(`${header}\n`))).rejects.toThrow("console.gone, which this version of the console does not have");
    const sneaky = JSON.stringify({ format: 1, schema: "console", at: "2026-12-04T00:00:00Z", tables: [] });
    const row = JSON.stringify({ table: "sessions", row: {} });
    await expect(restoreDatabase(into, gzipSync(`${sneaky}\n${row}\n`))).rejects.toThrow("its own header does not list");
  });
});

describe("the nightly run", () => {
  const MIDNIGHT = new Date("2026-12-05T00:20:00Z");

  it("makes one backup a day, named for the moment, and records it", async () => {
    const db = await database();
    const kept = directory();
    const store = directoryStore(kept);
    expect(await lastBackupAt(db)).toBeNull();

    expect(await backUpIfDue(db, store, MIDNIGHT)).toBe("database/2026-12-05T00-20-00Z.ndjson.gz");
    expect(readdirSync(join(kept, "database"))).toEqual(["2026-12-05T00-20-00Z.ndjson.gz"]);
    expect(await lastBackupAt(db)).toBeInstanceOf(Date);
    const [row] = await auditRows(db);
    expect(row).toMatchObject({ action: "backup", actor_login: null, detail: { object: "database/2026-12-05T00-20-00Z.ndjson.gz", tables: 22, rows: 0 } });
  });

  it("does nothing more that day, whatever restarts, and backs up again the next", async () => {
    const db = await database();
    const store = directoryStore(directory());
    const today = new Date();
    expect(await backUpIfDue(db, store, today)).not.toBeNull();
    expect(await backUpIfDue(db, store, today)).toBeNull();
    const tomorrow = new Date(today.getTime() + 24 * 3_600_000);
    expect(await backUpIfDue(db, store, tomorrow)).toBe(backupName(tomorrow));
  });

  it("never writes over a copy: a new, empty database makes its own beside the old one", async () => {
    const kept = directory();
    const store = directoryStore(kept);
    const lost = await database();
    await audit(lost, "sign_in", null);
    const good = (await backUpIfDue(lost, store, MIDNIGHT)) as string;

    // The database is lost and a new one takes its place later the same day.
    const fresh = await database();
    const later = new Date(MIDNIGHT.getTime() + 3 * 3_600_000);
    const second = (await backUpIfDue(fresh, store, later)) as string;
    expect(second).not.toBe(good);
    expect(readdirSync(join(kept, "database")).sort()).toEqual([good, second].map((name) => name.replace("database/", "")).sort());
    const into = await database();
    expect(await restoreDatabase(into, await store.get(good))).toEqual({ tables: 22, rows: 1 });

    // And the same name twice is refused rather than replaced.
    await expect(store.put(good, Buffer.from("empty"))).rejects.toThrow();
  });

  it("records nothing when the copy could not be stored, so the next hour tries again", async () => {
    const db = await database();
    const failing = { put: () => Promise.reject(new Error("bucket down")), get: () => Promise.reject(new Error("unused")) };
    await expect(backUpIfDue(db, failing, MIDNIGHT)).rejects.toThrow("bucket down");
    expect(await lastBackupAt(db)).toBeNull();
    expect(await backUpIfDue(db, directoryStore(directory()), MIDNIGHT)).not.toBeNull();
  });

  it("can be restored from where it was stored", async () => {
    const db = await database();
    await audit(db, "sign_in", null);
    const store = directoryStore(directory());
    const name = await backUpIfDue(db, store, MIDNIGHT);
    const into = await database();
    expect(await restoreDatabase(into, await store.get(name as string))).toEqual({ tables: 22, rows: 1 });
  });
});

describe("the backups bucket", () => {
  it("is written and read with the machine's own identity", async () => {
    const calls: { url: string; method: string; authorization: string | null; type: string | null }[] = [];
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, method: init?.method ?? "GET", authorization: headers.get("authorization"), type: headers.get("content-type") });
      if (url.startsWith("http://metadata.google.internal/")) return Promise.resolve(Response.json({ access_token: "machine-token" }));
      return Promise.resolve(new Response(init?.method === "POST" ? "{}" : "the bytes"));
    }) as typeof fetch;
    const store = bucketStore("console-test-backups", fetchImpl);

    await store.put("database/2026-12-05.ndjson.gz", Buffer.from("x"));
    expect((await store.get("database/2026-12-05.ndjson.gz")).toString()).toBe("the bytes");
    expect(calls.filter((call) => !call.url.startsWith("http://metadata"))).toEqual([
      {
        url: "https://storage.googleapis.com/upload/storage/v1/b/console-test-backups/o?uploadType=media&ifGenerationMatch=0&name=database%2F2026-12-05.ndjson.gz",
        method: "POST",
        authorization: "Bearer machine-token",
        type: "application/gzip",
      },
      {
        url: "https://storage.googleapis.com/storage/v1/b/console-test-backups/o/database%2F2026-12-05.ndjson.gz?alt=media",
        method: "GET",
        authorization: "Bearer machine-token",
        type: null,
      },
    ]);
  });

  it("says which object the bucket refused", async () => {
    const fetchImpl = ((input: string | URL | Request) =>
      Promise.resolve(String(input).startsWith("http://metadata") ? Response.json({ access_token: "t" }) : new Response("no", { status: 403 }))) as typeof fetch;
    await expect(bucketStore("b", fetchImpl).put("database/x.ndjson.gz", Buffer.from("x"))).rejects.toThrow(
      "The backups bucket answered HTTP 403 for database/x.ndjson.gz.",
    );
  });

  it("refuses to write over a copy the bucket already holds", async () => {
    const fetchImpl = ((input: string | URL | Request) =>
      Promise.resolve(String(input).startsWith("http://metadata") ? Response.json({ access_token: "t" }) : new Response("no", { status: 412 }))) as typeof fetch;
    await expect(bucketStore("b", fetchImpl).put("database/x.ndjson.gz", Buffer.from("x"))).rejects.toThrow(
      "The backups bucket already holds database/x.ndjson.gz, and a backup is never written over.",
    );
  });
});

describe("the Health page's backup line", () => {
  const NOON = new Date("2026-12-04T17:00:00Z");
  const lineOf = (body: string) => (JSON.parse(body) as HealthData).console.lines.find((line) => line.label === "Last backup");
  const textOf = (body: string) => `Last backup ${lineOf(body)?.value ?? ""}`;
  const health = async (r: Running) => {
    const browser = r.browser();
    await browser.signIn(OWNER);
    return textOf(await (await browser.get("/health.json")).text());
  };

  it("says backups are off on a machine that keeps none", async () => {
    running = await start({ now: () => NOON });
    expect(await health(running)).toContain("Last backup Off on this machine");
  });

  it("says none yet, then when the newest was made, then marks it late", async () => {
    let clock = NOON;
    running = await start({ now: () => clock, backups: true });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const page = async () => (await browser.get("/health.json")).text();
    expect(textOf(await page())).toContain("Last backup None yet");

    await running.db.query("insert into console.audit_log (at, action) values ($1, 'backup')", [new Date("2026-12-04T05:10:00Z")]);
    let html = await page();
    expect(textOf(html)).toContain("Last backup December 4, 2026 at 12:10 AM Eastern");
    expect(lineOf(html)).toMatchObject({ symbol: "ok", word: "Made" });

    clock = new Date("2026-12-06T05:00:00Z");
    await browser.signIn(OWNER);
    html = await page();
    expect(lineOf(html)).toMatchObject({ symbol: "bad", word: "Late" });
  });
});
