import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { challengeFor, isVerifier, newVerifier } from "./auth/pkce.js";
import { isAllowed, parseConfig } from "./config.js";
import { dayIn, dayStart } from "./day.js";
import { bootHint, isLocalDatabase, tlsOptions, withoutTlsSettings } from "./db.js";
import { cookie, parseCookies } from "./http/cookies.js";
import { escapeHtml, face, writtenDate } from "./http/pages.js";
import { migrate, readMigrations } from "./migrate.js";
import { loadSecrets } from "./secrets.js";
import { sameToken } from "./sessions.js";
import { MIGRATIONS, testDatabase } from "./testing/harness.js";

const VALID = {
  publicUrl: "https://console.example",
  supabaseUrl: "https://ref.supabase.co",
  gcpProjectId: "console-project",
  allowlist: [{ id: 7, login: "someone" }],
  release: "abc123",
};

describe("config", () => {
  it("reads a build's config", () => {
    expect(parseConfig(VALID)).toEqual({ ...VALID, port: 8080, backupsBucket: null });
    expect(parseConfig({ ...VALID, backupsBucket: "console-project-backups" }).backupsBucket).toBe("console-project-backups");
    expect(parseConfig(VALID, { PORT: "9000" }).port).toBe(9000);
  });

  it("stops the boot on anything that decides who gets in or what is talked to", () => {
    expect(() => parseConfig({ ...VALID, allowlist: undefined })).toThrow(/allowlist/);
    expect(() => parseConfig({ ...VALID, allowlist: [{ login: "no-id" }] })).toThrow(/numeric id/);
    expect(() => parseConfig({ ...VALID, allowlist: [{ id: "7", login: "text-id" }] })).toThrow(/numeric id/);
    expect(() => parseConfig({ ...VALID, publicUrl: "http://console.example" })).toThrow(/https/);
    expect(() => parseConfig({ ...VALID, publicUrl: "https://console.example/path" })).toThrow(/no path/);
    expect(() => parseConfig({ ...VALID, supabaseUrl: undefined })).toThrow(/supabaseUrl/);
    expect(() => parseConfig({ ...VALID, gcpProjectId: "" })).toThrow(/gcpProjectId/);
    expect(() => parseConfig(VALID, { PORT: "0" })).toThrow(/PORT/);
  });

  it("keeps the name an allowlist entry gives, and refuses one that could not sit in a signature", () => {
    expect(parseConfig({ ...VALID, allowlist: [{ id: 7, login: "someone", name: " Sam " }] }).allowlist).toEqual([{ id: 7, login: "someone", name: "Sam" }]);
    expect(parseConfig(VALID).allowlist).toEqual([{ id: 7, login: "someone" }]);
    for (const name of ["", "Two\nlines", "under_score", "x".repeat(61), 7]) {
      expect(() => parseConfig({ ...VALID, allowlist: [{ id: 7, login: "someone", name }] })).toThrow(/name/);
    }
  });

  it("an empty allowlist lets nobody in", () => {
    const config = parseConfig({ ...VALID, allowlist: [] });
    expect(isAllowed(config, 7)).toBe(false);
    expect(isAllowed(parseConfig(VALID), 7)).toBe(true);
    expect(isAllowed(parseConfig(VALID), 8)).toBe(false);
  });
});

describe("the sign-in proof", () => {
  it("matches RFC 7636's worked example", () => {
    expect(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("makes a new verifier each time", () => {
    const first = newVerifier();
    expect(isVerifier(first)).toBe(true);
    expect(newVerifier()).not.toBe(first);
    expect(isVerifier("short")).toBe(false);
    expect(isVerifier("has spaces ".repeat(6))).toBe(false);
  });
});

describe("cookies and pages", () => {
  it("parses a cookie header, keeping the first of a repeated name", () => {
    const cookies = parseCookies("a=1; b=two=2; a=3; broken");
    expect([...cookies]).toEqual([
      ["a", "1"],
      ["b", "two=2"],
    ]);
    expect(parseCookies(undefined).size).toBe(0);
  });

  it("marks a cookie Secure only when the console is served over https", () => {
    expect(cookie("n", "v", { maxAgeSeconds: 60, secure: true })).toBe("n=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=60; Secure");
    expect(cookie("n", "v", { maxAgeSeconds: 60, secure: false })).not.toContain("Secure");
  });

  it("escapes what reaches a page and writes dates out", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
    expect(writtenDate(new Date("2026-12-04T18:30:00Z"))).toBe("December 4, 2026 at 1:30 PM Eastern");
  });

  it("gives a person the first letter of their name, and an agent's account two letters and its name", () => {
    const letter = (html: string) => />([^<]*)<\/span>$/.exec(html)?.[1];
    expect(letter(face("pdcarlson"))).toBe("P");
    expect(face("pdcarlson")).toContain('aria-hidden="true"');
    // An account's mark is the initials of its name's first two words (marks.spec.ts has the whole rule).
    expect(["Account A", "Account B", "Burner Account", "Frapp Devs Admin", " laptop  "].map((name) => letter(face(name, true, true)))).toEqual(["AA", "AB", "BA", "FD", "LA"]);
    expect(face("Account A", true, true)).toContain('class="av s2 sq ');
    // The square's title says whose it is. Beside its written name it is not said again; standing alone, the name is what is said.
    expect(face(`Account "A"`, true, true)).toContain('aria-hidden="true" title="Account &quot;A&quot;"');
    expect(face(`Account "A"`, true, true, true)).toContain('role="img" aria-label="Account &quot;A&quot;" title="Account &quot;A&quot;"');
    expect(letter(face("", true, true))).toBe("?");
    // The colour is the name's, the same on every page.
    expect(/ c\d/.exec(face("Burner Account", true, true))?.[0]).toBe(/ c\d/.exec(face("Burner Account", false, true))?.[0]);
  });

  it("compares tokens whole", () => {
    expect(sameToken("abc", "abc")).toBe(true);
    expect(sameToken("abc", "abd")).toBe(false);
    expect(sameToken("abc", "abcd")).toBe(false);
    expect(sameToken("", "abc")).toBe(false);
  });
});

describe("the owner's day", () => {
  it("starts at midnight in the owner's time zone, on a day the clocks change too", () => {
    for (const [at, starts] of [
      // An ordinary winter afternoon: five hours behind UTC.
      ["2026-12-04T17:00:00Z", "2026-12-04T05:00:00Z"],
      // Just after midnight there, and just before it.
      ["2026-12-04T05:00:01Z", "2026-12-04T05:00:00Z"],
      ["2026-12-04T04:59:59Z", "2026-12-03T05:00:00Z"],
      // The clocks went back at 2 AM: the afternoon is 15 hours of clock time from a midnight 16 hours ago.
      ["2026-11-01T20:00:00Z", "2026-11-01T04:00:00Z"],
      // The clocks went forward at 2 AM.
      ["2026-03-08T20:00:00Z", "2026-03-08T05:00:00Z"],
    ] as const) {
      expect([at, dayStart(new Date(at)).toISOString()]).toEqual([at, starts.replace("Z", ".000Z")]);
      expect(dayIn(dayStart(new Date(at)))).toBe(dayIn(new Date(at)));
    }
  });
});

describe("the database connection", () => {
  it("is verified when a build ships the authority's certificate, and still encrypted when it does not", () => {
    const remote = "postgresql://postgres.ref:secret@aws-0-us-east-1.pooler.supabase.com:5432/postgres";
    expect(tlsOptions(remote, "CERT")).toEqual({ ca: "CERT", rejectUnauthorized: true });
    expect(tlsOptions(remote, null)).toEqual({ rejectUnauthorized: false });
    expect(tlsOptions("postgresql://postgres:secret@localhost:5432/postgres", null)).toBe(false);
    // A `sslmode` in the stored URL would replace those options inside `pg`, so it never reaches it.
    expect(withoutTlsSettings(`${remote}?sslmode=require&application_name=console`)).toBe(`${remote}?application_name=console`);
    expect(withoutTlsSettings(remote)).toBe(remote);
    expect(isLocalDatabase("postgresql://postgres:secret@127.0.0.1:5432/postgres")).toBe(true);
    expect(isLocalDatabase(remote)).toBe(false);
    expect(isLocalDatabase("not a url")).toBe(false);
  });

  it("says which connection string to store when a boot fails on an IPv6-only host", () => {
    expect(bootHint("connect ENETUNREACH 2001:db8:85a3::8a2e:370:7334:5432 - Local (:::0)")).toContain("session pooler");
    expect(bootHint("connect ENETUNREACH 192.0.2.10:5432")).toBeNull();
    expect(bootHint("password authentication failed for user \"postgres\"")).toBeNull();
  });
});

describe("migrations", () => {
  it("apply once, and a second run changes nothing", async () => {
    const db = await testDatabase();
    try {
      const migrations = readMigrations(MIGRATIONS);
      expect(migrations.length).toBeGreaterThan(0);
      expect(await migrate(db, migrations)).toEqual([]);
      const { rows } = await db.query<{ name: string }>("select name from console_meta.migrations order by name");
      expect(rows.map((row) => row.name)).toEqual(migrations.map((migration) => migration.name));
    } finally {
      await db.close();
    }
  });

  it("stop the boot when one that already ran has been edited", async () => {
    const db = await testDatabase();
    try {
      const [first, ...rest] = readMigrations(MIGRATIONS);
      if (!first) throw new Error("no migrations");
      await expect(migrate(db, [{ ...first, sql: `${first.sql}\n-- edited` }, ...rest])).rejects.toThrow(/was changed after it ran/);
    } finally {
      await db.close();
    }
  });

  it("match migrations.lock.json: a shipped migration is never edited, only followed by a new one", () => {
    const lock = JSON.parse(readFileSync(new URL("../migrations.lock.json", import.meta.url), "utf8")) as Record<string, string>;
    const actual = Object.fromEntries(
      readMigrations(MIGRATIONS).map((migration) => [migration.name, createHash("sha256").update(migration.sql).digest("hex")]),
    );
    // A new migration adds its line here; a changed line means a shipped file was edited.
    expect(actual).toEqual(lock);
  });

  it("leave every console table with row level security on and nothing granted to everyone", async () => {
    const db = await testDatabase();
    try {
      const { rows } = await db.query<{ name: string; rls: boolean; acl: string | null }>(
        "select n.nspname || '.' || c.relname as name, c.relrowsecurity as rls, c.relacl::text as acl " +
          "from pg_class c join pg_namespace n on n.oid = c.relnamespace " +
          "where n.nspname in ('console', 'console_meta') and c.relkind = 'r' order by 1",
      );
      expect(rows.map((row) => row.name)).toEqual([
        "console.access_gaps",
        "console.account_limits",
        "console.account_meter_readings",
        "console.account_meters",
        "console.account_reach",
        "console.agent_call_details",
        "console.agent_calls",
        "console.agent_cards",
        "console.agent_connections",
        "console.agent_message_reads",
        "console.agent_messages",
        "console.agent_notes",
        "console.agent_plans",
        "console.agent_queue",
        "console.agent_sessions",
        "console.agent_start_addresses",
        "console.agent_starts",
        "console.agent_tokens",
        "console.api_load_hours",
        "console.api_load_minutes",
        "console.api_load_reads",
        "console.api_speed_callers",
        "console.api_speed_hours",
        "console.api_speed_minutes",
        "console.audit_log",
        "console.db_egress_days",
        "console.db_query_totals",
        "console.db_top_queries",
        "console.epic_goes",
        "console.form_once",
        "console.github_deliveries",
        "console.github_items",
        "console.github_pulls",
        "console.github_sync",
        "console.holds",
        "console.hub_messages",
        "console.hub_reads",
        "console.included_sweeps",
        "console.item_now",
        "console.jobs",
        "console.lesson_verdicts",
        "console.lessons",
        "console.manager_calls",
        "console.plan_journeys",
        "console.provider_keys",
        "console.repo_writers",
        "console.sentry_errors",
        "console.sentry_sync",
        "console.sessions",
        "console.settings",
        "console.speed_reads",
        "console.speed_summaries",
        "console.speed_windows",
        "console.stalls",
        "console.stitch_pulls",
        "console.stitch_reviews",
        "console.tool_keys",
        "console.tool_switches",
        "console.uptime_checks",
        "console_meta.migrations",
      ]);
      for (const row of rows) {
        expect([row.name, row.rls]).toEqual([row.name, true]);
        // A grant to everyone shows in an access list as an entry with no role name before the "=".
        expect(row.acl ?? "").not.toMatch(/[{,]=/);
      }
      const schemas = await db.query<{ acl: string | null }>(
        "select nspacl::text as acl from pg_namespace where nspname in ('console', 'console_meta')",
      );
      for (const schema of schemas.rows) expect(schema.acl ?? "").not.toMatch(/[{,]=/);
    } finally {
      await db.close();
    }
  });
});

describe("secrets", () => {
  it("come from the environment for a developer or a test", async () => {
    const fetchImpl = (() => Promise.reject(new Error("no network expected"))) as typeof fetch;
    expect(
      await loadSecrets({ projectId: "p", env: { DATABASE_URL: "db", SUPABASE_PUBLISHABLE_KEY: "key" }, fetchImpl }),
    ).toEqual({ databaseUrl: "db", supabasePublishableKey: "key" });
  });

  it("come from the project's Secret Manager on the machine, with the machine's own identity", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seen.push(url);
      if (url.startsWith("http://metadata.google.internal/")) {
        expect(headers.get("metadata-flavor")).toBe("Google");
        return Response.json({ access_token: "machine-token" });
      }
      expect(headers.get("authorization")).toBe("Bearer machine-token");
      const name = /secrets\/([A-Z_]+)\//.exec(url)?.[1] ?? "";
      return Response.json({ payload: { data: Buffer.from(`value-of-${name}\n`).toString("base64") } });
    }) as typeof fetch;
    expect(await loadSecrets({ projectId: "console-project", env: {}, fetchImpl })).toEqual({
      databaseUrl: "value-of-DATABASE_URL",
      supabasePublishableKey: "value-of-SUPABASE_PUBLISHABLE_KEY",
    });
    expect(seen.filter((url) => url.includes("secretmanager"))).toEqual([
      "https://secretmanager.googleapis.com/v1/projects/console-project/secrets/DATABASE_URL/versions/latest:access",
      "https://secretmanager.googleapis.com/v1/projects/console-project/secrets/SUPABASE_PUBLISHABLE_KEY/versions/latest:access",
    ]);
  });

  it("stop the boot when a secret is missing, without printing a value", async () => {
    const fetchImpl = (async (input: string | URL | Request) =>
      String(input).startsWith("http://metadata")
        ? Response.json({ access_token: "t" })
        : new Response("{}", { status: 404 })) as typeof fetch;
    await expect(loadSecrets({ projectId: "p", env: {}, fetchImpl })).rejects.toThrow(/HTTP 404 for (DATABASE_URL|SUPABASE_PUBLISHABLE_KEY) in p/);
  });
});
