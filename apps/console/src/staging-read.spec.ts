import { describe, expect, it } from "vitest";
import { readToolFor } from "./gaps.js";
import { createPace, createStagingReader, refusalOf, ROWS_MOST, StagingRefused, type StagingReader } from "./staging-read.js";
import type { ToolContext } from "./tool-kit.js";
import { STAGING_TOOLS } from "./tools-staging.js";

describe("refusalOf", () => {
  it.each([
    "select count(*) from users",
    "  SELECT status, count(*) from event_attendance group by 1;",
    "with x as (select 1) select * from x",
    "table chapters",
    "values (1)",
    "explain select 1",
    "-- why\nselect 1",
    "/* a note */ select 1",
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
    ["explain analyze delete from users", /explain analyze/],
    ["select 1; select 2", /one statement/],
    ["select 1; delete from users", /one statement/],
    ["-- select\ndelete from users", /Only a read/],
    ["select * from net._http_response", /net schema/],
    [`select * from "net".http_request_queue`, /net schema/],
    ["select " + "1,".repeat(2_100) + "1", /longer than/],
  ])("refuses %s", (sql, why) => expect(refusalOf(sql)).toMatch(why));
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
  it("points a staging database gap at staging_query", () => {
    expect(readToolFor({ what: "Supabase staging", neededFor: "read row statuses for #7700" })?.tool).toBe("staging_query");
    expect(readToolFor({ what: "SUPABASE_SERVICE_ROLE_KEY", neededFor: "count chapters on staging database" })?.tool).toBe("staging_query");
  });
  it("leaves other gaps alone", () => {
    expect(readToolFor({ what: "Sentry", neededFor: "read the stack of FRAPP-API-1" })).toBeNull();
    expect(readToolFor({ what: "staging.frapp.live", neededFor: "open the web app" })).toBeNull();
  });
});

describe("staging_query", () => {
  const [tool] = STAGING_TOOLS;
  const contextWith = (reader: StagingReader | null, session = "s1") =>
    ({ staging: () => reader, session: { id: session }, caller: { connectionId: 1 }, now: new Date() }) as unknown as ToolContext;
  const reader = (read: StagingReader["read"]): StagingReader => ({ read, close: async () => {} });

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
    const answered = await tool!.run(contextWith(reader(async () => ({ columns: ["n"], rows: [[3]], cut: false, ms: 4 })), "s2"), { sql: "select count(*) as n from users" });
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
});

// Against a real database, as the role: set STAGING_READ_TEST_URL to a login of `console_reader` on the local stack
// (`alter role console_reader with login password '...'` as postgres there; never on staging or production).
// A developer's own run sets it; no turbo task reads it.
// eslint-disable-next-line turbo/no-undeclared-env-vars
const url = process.env.STAGING_READ_TEST_URL;
describe.skipIf(!url)("createStagingReader against the local stack", () => {
  const live = () => createStagingReader(url!);

  it("reads counts and statuses, cuts at 200 rows, and gives the database's refusals", async () => {
    const reading = live();
    try {
      const counted = await reading.read("select count(*) as n from users");
      expect(counted.columns).toEqual(["n"]);
      const many = await reading.read("select g from generate_series(1, 500) g");
      expect(many.rows).toHaveLength(ROWS_MOST);
      expect(many.cut).toBe(true);
      const explained = await reading.read("explain select id from users");
      expect(explained.rows.length).toBeGreaterThan(0);
      for (const [sql, code] of [
        ["select email from users", "42501"],
        ["select content from chat_messages", "42501"],
        // Wrapped to cap its rows, a data-modifying CTE is refused as not at the top level; the read-only transaction and the grants stand behind that.
        ["with gone as (delete from users returning id) select count(*) from gone", "0A000"],
        ["select id from auth.users", "42501"],
        ["select pg_sleep(10)", "57014"],
        ["select 1; select 2", "42601"],
      ] as const) {
        const refused = await reading.read(sql).then(
          () => null,
          (error: unknown) => error,
        );
        expect(refused, sql).toBeInstanceOf(StagingRefused);
        expect((refused as StagingRefused).code, sql).toBe(code);
      }
    } finally {
      await reading.close();
    }
  }, 30_000);
});
