import { describe, expect, it, vi } from "vitest";

import {
  createTeamReads,
  ERROR_LOG_SQL,
  slowOnes,
  TeamNotSetUp,
  type SlowStatement,
  type TeamReads,
} from "./team-reads.js";
import type { ToolContext } from "./tool-kit.js";
import { TEAM_TOOLS } from "./tools-team.js";

const statement = (over: Partial<SlowStatement>): SlowStatement => ({
  queryid: "1",
  role: "authenticator",
  calls: 100,
  total_ms: 50_000,
  mean_ms: 500,
  query: "select 1 from chat_messages where channel_id = $1",
  ...over,
});

describe("slowOnes", () => {
  it("keeps the skill's bar: 20 calls, a mean over 150 ms, the API's roles, not Supabase's own", () => {
    const kept = slowOnes([
      statement({ queryid: "a" }),
      statement({ queryid: "few", calls: 19 }),
      statement({ queryid: "quick", mean_ms: 150 }),
      statement({ queryid: "admin", role: "supabase_admin" }),
      statement({ queryid: "tz", query: "select name from pg_timezone_names" }),
      statement({
        queryid: "rt",
        query: "select wal from realtime.list_changes($1)",
      }),
      statement({ queryid: "b", total_ms: 90_000 }),
    ]);
    expect(kept.map((one) => one.queryid)).toEqual(["b", "a"]);
  });

  it("keeps the 15 costliest", () => {
    const many = Array.from({ length: 20 }, (_, n) =>
      statement({ queryid: String(n), total_ms: n * 1_000 }),
    );
    expect(slowOnes(many)).toHaveLength(15);
    expect(slowOnes(many)[0]?.queryid).toBe("19");
  });
});

describe("createTeamReads", () => {
  const now = new Date("2026-12-14T17:00:00Z");

  it("says which secret is missing instead of reading", async () => {
    const team = createTeamReads({
      url: async () => null,
      logsToken: async () => null,
      fetch: vi.fn(),
    });
    await expect(team.devChannel(now)).rejects.toMatchObject({
      secret: "STAGING_READ_DATABASE_URL",
    });
    await expect(team.statements("production")).rejects.toMatchObject({
      secret: "PRODUCTION_READ_DATABASE_URL",
    });
    await expect(
      team.postgresErrors("staging", now, now),
    ).rejects.toBeInstanceOf(TeamNotSetUp);
  });

  it("reads Postgres errors from Supabase's log API with the one fixed query, the project's ref and the token", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            result: [
              {
                sev: "ERROR",
                code: "23505",
                msg: 'duplicate key value violates unique constraint "x"',
                n: 3,
                first: 1_765_731_600_000_000,
                last: "2026-12-14T16:00:00Z",
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const team = createTeamReads({
      url: async () => null,
      logsToken: async () => "token-value",
      fetch: fetchImpl as unknown as typeof fetch,
    });
    const start = new Date("2026-12-13T17:00:00Z");
    const rows = await team.postgresErrors("production", start, now);
    expect(rows).toEqual([
      {
        sev: "ERROR",
        code: "23505",
        msg: 'duplicate key value violates unique constraint "x"',
        n: 3,
        first: "2025-12-14T17:00:00.000Z",
        last: "2026-12-14T16:00:00Z",
      },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://api.supabase.com/v1/projects/unttyvyfezddlyafcydh/analytics/endpoints/logs.all",
    );
    expect(parsed.searchParams.get("sql")).toBe(ERROR_LOG_SQL);
    expect(parsed.searchParams.get("iso_timestamp_start")).toBe(
      start.toISOString(),
    );
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>).authorization).toBe(
      "Bearer token-value",
    );
  });

  it("says a refusal of the log API in words, never the token", async () => {
    const team = createTeamReads({
      url: async () => null,
      logsToken: async () => "token-value",
      fetch: (async () =>
        new Response("no", { status: 403 })) as unknown as typeof fetch,
    });
    const failure = await team
      .postgresErrors("staging", new Date(now.getTime() - 3_600_000), now)
      .catch((error: Error) => error);
    expect((failure as Error).message).toMatch(/HTTP 403/);
    expect((failure as Error).message).not.toContain("token-value");
  });
});

describe("the team tools", () => {
  const byName = (name: string) => TEAM_TOOLS.find((one) => one.name === name)!;
  const fake = (over: Partial<TeamReads> = {}): TeamReads => ({
    devChannel: async () => [],
    statements: async () => [],
    tableScans: async () => [],
    postgresErrors: async () => [],
    ...over,
  });
  const contextOf = (team?: TeamReads) =>
    ({ now: new Date("2026-12-14T17:00:00Z"), team }) as unknown as ToolContext;

  it("dev_channel keeps no texts in the call log", () => {
    expect(byName("dev_channel").private).toBe(true);
  });

  it("dev_channel passes the moment on and answers where the read got to", async () => {
    const devChannel = vi.fn(async () => [
      {
        id: "m1",
        created_at: "2026-12-14T10:00:00.000Z",
        edited_at: null,
        author: "Pat",
        reply_to_id: null,
        thread_root_id: null,
        content: "an idea",
        attachments: 0,
      },
    ]);
    const { result: answer } = (await byName("dev_channel").run(
      contextOf(fake({ devChannel })),
      { since: "2026-12-08T12:37:48Z" },
    )) as { result: { count: number; through: string } };
    expect(devChannel).toHaveBeenCalledWith(new Date("2026-12-08T12:37:48Z"));
    expect(answer).toMatchObject({
      count: 1,
      cut: false,
      through: "2026-12-14T10:00:00.000Z",
    });
  });

  it("dev_channel refuses a moment that is not ISO 8601", async () => {
    await expect(
      byName("dev_channel").run(contextOf(fake()), { since: "yesterday" }),
    ).rejects.toThrow(/ISO 8601/);
  });

  it("db_health answers each part on its own, and names the secret a part is missing", async () => {
    const { result: answer } = (await byName("db_health").run(
      contextOf(
        fake({
          statements: async () => [statement({})],
          postgresErrors: async () => {
            throw new TeamNotSetUp("SUPABASE_LOGS_TOKEN");
          },
        }),
      ),
      { env: "production" },
    )) as {
      result: {
        statements: { ok: boolean };
        tables: { ok: boolean };
        errors: {
          ok: boolean;
          not_set_up?: string;
          start: string;
          end: string;
        };
      };
    };
    expect(answer.statements.ok).toBe(true);
    expect(answer.tables.ok).toBe(true);
    expect(answer.errors).toMatchObject({
      ok: false,
      not_set_up: "SUPABASE_LOGS_TOKEN",
      start: "2026-12-13T17:00:00.000Z",
      end: "2026-12-14T17:00:00.000Z",
    });
  });

  it("db_health refuses an error window over 24 hours", async () => {
    await expect(
      byName("db_health").run(contextOf(fake()), {
        env: "staging",
        start: "2026-12-12T00:00:00Z",
        end: "2026-12-14T00:00:00Z",
      }),
    ).rejects.toThrow(/24 hours/);
  });

  it("says so where the console has no team reads", async () => {
    await expect(
      byName("dev_channel").run(contextOf(), { since: "2026-12-08T12:37:48Z" }),
    ).rejects.toThrow(/no team reads/);
  });
});
