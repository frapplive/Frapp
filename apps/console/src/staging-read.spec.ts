import { describe, expect, it } from "vitest";
import { readToolFor } from "./gaps.js";
import { createPace, createStagingReader, PACE_CALLS, PACE_WINDOW_MS, planRefusal, refusalOf, ROW_BYTES_MOST, ROWS_MOST, StagingRefused, statementOf, wrapped, type StagingReader } from "./staging-read.js";
import type { ToolContext } from "./tool-kit.js";
import { STAGING_TOOLS } from "./tools-staging.js";

describe("refusalOf", () => {
  it.each([
    "select count(*) from users",
    "  SELECT status, count(*) from event_attendance group by 1;",
    "with x as (select 1) select * from x",
    "table chapters",
    "values (1)",
    "-- why\nselect 1",
    "select count(*) from users; -- how many",
    "select ';' as semi",
    `select 1 as "a;b"`,
    "select 'it''s; fine'",
  ])("lets a read through: %s", (sql) => expect(refusalOf(sql)).toBeNull());

  it.each([
    ["", /empty/],
    ["   ;  ", /empty/],
    ["insert into chapters (id) values (gen_random_uuid())", /Only a read/],
    ["update users set graduation_year = 1", /Only a read/],
    ["set role postgres", /Only a read/],
    ["begin", /Only a read/],
    ["explain select 1", /explain is not taken/],
    ["explain analyse delete from users", /explain is not taken/],
    ["select 1; select 2", /one statement/],
    ["select 1; delete from users", /one statement/],
    ["-- select\ndelete from users", /Only a read/],
    ["/* a note */ select 1", /comments/],
    ["/* /* */ explain */ select 1", /comments/],
    ["select " + "1,".repeat(2_100) + "1", /longer than/],
  ])("refuses %s", (sql, why) => expect(refusalOf(sql)).toMatch(why));
});

describe("statementOf and wrapped", () => {
  it("takes out -- comments and a trailing ; so the wrapper holds a statement", () => {
    expect(statementOf("select count(*) from users; -- how many")).toBe("select count(*) from users");
    expect(statementOf("select '--not a comment' as x;")).toBe("select '--not a comment' as x");
  });
  it("caps rows and each row's size", () => {
    const text = wrapped("select 1");
    expect(text).toContain(`limit ${ROWS_MOST + 1}`);
    expect(text).toContain(`pg_column_size(staging_query.*) <= ${ROW_BYTES_MOST}`);
    // The statement ends on its own line, so a -- left in it cannot comment the wrapper's close out.
    expect(text).toMatch(/\nselect 1\n\)/);
  });
});

describe("planRefusal", () => {
  const scan = (schema: string, output: string[] = []) => [{ Plan: { "Node Type": "Seq Scan", "Relation Name": "t", Schema: schema, Output: output } }];
  it("lets a plan of public and pg_catalog through", () => {
    expect(planRefusal(scan("public", ["t.id", "count(*)", "pg_catalog.now()"]))).toBeNull();
    expect(planRefusal([{ Plan: { "Node Type": "Result", Output: ["'a.b'::text", "generate_series(1, 3)"] } }])).toBeNull();
  });
  it.each([
    ["a table in net, however the text spelt it", scan("net"), /net schema/],
    ["a relation in storage, deep in a sub-plan", [{ Plan: { Plans: [{ Plans: [{ Schema: "storage" }] }] } }], /storage schema/],
    ["query_to_xml, which runs SQL given as text", [{ Plan: { Output: ["query_to_xml(('select * from n'::text || 'et._http_response'::text), true, false, ''::text)"] } }], /query_to_xml/],
    ["table_to_xml", [{ Plan: { Filter: "(table_to_xml('x'::regclass, true, false, ''::text) IS NOT NULL)" } }], /table_to_xml/],
    ["set_config", [{ Plan: { Output: ["set_config('statement_timeout'::text, '0'::text, true)"] } }], /set_config/],
    ["a function qualified with another schema", [{ Plan: { Output: ["net.http_get('http://x'::text)"] } }], /net schema/],
    ["a quoted schema", [{ Plan: { Output: ['"net"."http_get"(\'http://x\'::text)'] } }], /net schema/],
  ])("refuses %s", (_label, plan, why) => expect(planRefusal(plan)).toMatch(why));
});

describe("createPace", () => {
  it("takes the window's calls, then says when the next is taken, per session", () => {
    const pace = createPace({ calls: 2, windowMs: 60_000 });
    const at = new Date("2026-12-12T00:00:00Z");
    expect(pace.take("a", at)).toBe(true);
    expect(pace.take("a", new Date(at.getTime() + 1_000))).toBe(true);
    expect(pace.take("a", new Date(at.getTime() + 2_000))).toEqual({ retryAt: new Date(at.getTime() + 60_000) });
    expect(pace.take("b", new Date(at.getTime() + 2_000))).toBe(true);
    expect(pace.take("a", new Date(at.getTime() + 60_001))).toBe(true);
  });
});

describe("readToolFor", () => {
  it("points a staging database gap at staging_query while it can read", () => {
    expect(readToolFor({ kind: "connector", what: "Supabase staging", neededFor: "read row statuses for #7700" }, true)?.tool).toBe("staging_query");
    expect(readToolFor({ kind: "permission", what: "staging database", neededFor: "count chapters" }, true)?.tool).toBe("staging_query");
  });
  it("says nothing while it cannot, or for its own secret, or for other gaps", () => {
    expect(readToolFor({ kind: "connector", what: "Supabase staging", neededFor: "read row statuses" }, false)).toBeNull();
    expect(readToolFor({ kind: "secret", what: "STAGING_READ_DATABASE_URL", neededFor: "read the staging database" }, true)).toBeNull();
    expect(readToolFor({ kind: "connector", what: "Sentry", neededFor: "read the stack of FRAPP-API-1" }, true)).toBeNull();
    expect(readToolFor({ kind: "host", what: "staging.frapp.live", neededFor: "count the rows the page shows" }, true)).toBeNull();
  });
});

describe("staging_query", () => {
  const [tool] = STAGING_TOOLS;
  const contextWith = (reader: StagingReader | null, session = "s1", now = new Date()) =>
    ({ staging: () => reader, session: { id: session }, caller: { connectionId: 1 }, now }) as unknown as ToolContext;
  const reader = (read: StagingReader["read"]): StagingReader => ({ read, close: async () => {} });
  const answering = () => reader(async () => ({ columns: ["n"], rows: [[3]], cut: false, ms: 4 }));

  it("says it is not set up while no string is stored, and never reaches a database", async () => {
    const { result } = await tool!.run(contextWith(null), { sql: "select 1" });
    expect(result).toMatchObject({ not_set_up: true });
  });

  it("refuses a write before it reaches the database", async () => {
    let reached = false;
    const context = contextWith(
      reader(async () => {
        reached = true;
        return { columns: [], rows: [], cut: false, ms: 0 };
      }),
    );
    await expect(tool!.run(context, { sql: "delete from users" })).rejects.toThrow(/Only a read/);
    expect(reached).toBe(false);
  });

  it("answers the rows, and the database's refusal in its own words", async () => {
    const answered = await tool!.run(contextWith(answering(), "s2"), { sql: "select count(*) as n from users" });
    expect(answered.result).toEqual({ columns: ["n"], rows: [[3]], row_count: 1, cut: false, ms: 4 });
    const refused = await tool!.run(
      contextWith(
        reader(async () => {
          throw new StagingRefused("permission denied for table users", "42501");
        }),
        "s3",
      ),
      { sql: "select email from users" },
    );
    expect(refused.result).toMatchObject({ refused: true, code: "42501", error: "permission denied for table users" });
    expect((refused.result as { readable_columns?: string }).readable_columns).toMatch(/column_privileges/);
  });

  it(`takes ${PACE_CALLS} reads a session in ${PACE_WINDOW_MS / 60_000} minutes, then refuses until the window has moved`, async () => {
    const at = new Date("2026-12-12T01:00:00Z");
    const staging = answering();
    for (let call = 0; call < PACE_CALLS; call++) await tool!.run(contextWith(staging, "paced", new Date(at.getTime() + call * 1_000)), { sql: "select 1" });
    await expect(tool!.run(contextWith(staging, "paced", new Date(at.getTime() + PACE_CALLS * 1_000)), { sql: "select 1" })).rejects.toThrow(/reads in 10 minutes/);
    await expect(tool!.run(contextWith(staging, "another", new Date(at.getTime() + PACE_CALLS * 1_000)), { sql: "select 1" })).resolves.toBeTruthy();
    await expect(tool!.run(contextWith(staging, "paced", new Date(at.getTime() + PACE_WINDOW_MS + 1)), { sql: "select 1" })).resolves.toBeTruthy();
  });
});

// Against a real database, as the role: set STAGING_READ_TEST_URL to a login of `console_reader` on the local stack
// (`alter role console_reader with login password '...'` as postgres there; never on staging or production).
// A developer's own run sets it; no turbo task reads it.
// eslint-disable-next-line turbo/no-undeclared-env-vars
const url = process.env.STAGING_READ_TEST_URL;
describe.skipIf(!url)("createStagingReader against the local stack", () => {
  const live = () => createStagingReader(url!);

  it("reads counts and statuses, cuts at 200 rows, and refuses what it must", async () => {
    const reading = live();
    try {
      const counted = await reading.read("select count(*) as n from users; -- how many");
      expect(counted.columns).toEqual(["n"]);
      const many = await reading.read("select g from generate_series(1, 500) g");
      expect(many.rows).toHaveLength(ROWS_MOST);
      expect(many.cut).toBe(true);
      const heavy = await reading.read("select g, repeat('x', 100000) as big from generate_series(1, 3) g union all select 4, 'small'");
      expect(heavy.rows.map((row) => row[0])).toEqual([4]);
      for (const [sql, refusal] of [
        ["select email from users", "42501"],
        ["select content from chat_messages", "42501"],
        ["select local_date from birthday_posts", "42501"],
        ["select document_type from chapter_documents", "42501"],
        ["with gone as (delete from users returning id) select count(*) from gone", "0A000"],
        ["select pg_sleep(10)", "57014"],
        ["select 1; select 2", "42601"],
        ["select id from auth.users", /auth schema|permission denied/],
        ["select id from storage.objects", /storage schema|permission denied/],
        ["select * from vault.decrypted_secrets", /vault schema|permission denied/],
        ["select id from net._http_response", /net schema/],
        [`select id from U&"n\\0065t"._http_response`, /net schema/],
        ["select $$'$$, id from net._http_response --'", /net schema/],
        ["select query_to_xml('select * from n' || 'et._http_response', true, false, '')", /query_to_xml/],
        ["select set_config('transaction_read_only', 'off', true)", /set_config/],
        ["select net.http_get('http://example.com')", /net schema|permission denied/],
      ] as const) {
        const refused = await reading.read(sql).then(
          () => null,
          (error: unknown) => error,
        );
        expect(refused, sql).toBeInstanceOf(StagingRefused);
        if (typeof refusal === "string") expect((refused as StagingRefused).code, sql).toBe(refusal);
        else expect((refused as StagingRefused).message, sql).toMatch(refusal);
      }
    } finally {
      await reading.close();
    }
  }, 60_000);
});
