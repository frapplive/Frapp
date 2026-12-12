/**
 * `staging_query` (#7764): one read-only SQL statement on the staging
 * database, as the role `console_reader`, which may read ids, times, numbers
 * and status codes but never a name, an email or anything a member wrote.
 * How it is kept to reading is staging-read.ts; the column rule is
 * scripts/console-reader-rule.mjs.
 */

import { NotValid } from "./github-act.js";
import { createPace, PACE_CALLS, PACE_WINDOW_MS, refusalOf, ROW_BYTES_MOST, ROWS_MOST, SETUP_ISSUE, SQL_MOST, StagingRefused, StagingUnreachable, TIMEOUT_MS } from "./staging-read.js";
import { tool, type Tool } from "./tool-kit.js";

const pace = createPace();

/** Where an agent finds what it may read, said with a refusal for a private column. */
const WHAT_IS_READABLE =
  "select table_name, column_name from information_schema.column_privileges where grantee = 'console_reader' and table_name = '<table>'";

export const STAGING_TOOLS: Tool[] = [
  tool({
    name: "staging_query",
    title: "Read the staging database",
    description:
      `One read-only SQL statement on the staging database (Postgres, schema public), for counts, ids, timestamps and status codes: a bug's root cause, a scale check. It runs as a role that may read only columns that cannot hold what a member wrote: ids, times, numbers, true/false and codes such as status or kind. Names, emails, phones, message and comment text, file names, any other text and all jsonb are refused by the database ("permission denied for table ..."), so name the columns you want; select * on a table with any private column is refused. To see which columns of a table you may read: ${WHAT_IS_READABLE}. One select, with, table or values (no explain, no /* */ comments); only the public schema; ${TIMEOUT_MS / 1000} seconds at most; the first ${ROWS_MOST} rows come back, with "cut" true when there were more, and a row over ${ROW_BYTES_MOST / 1024} KB is left out. ${PACE_CALLS} reads per session in ${PACE_WINDOW_MS / 60_000} minutes. Staging holds a real chapter: never paste a row's ids into a public issue or pull request with what they identify.`,
    writes: false,
    input: {
      sql: { type: "string", description: "One read statement.", max: SQL_MOST },
      why: { type: "string", description: "One line on what you are finding out, for the log.", max: 200, optional: true },
    },
    async run(context, args) {
      const refused = refusalOf(args.sql);
      if (refused) throw new NotValid(refused);
      const reader = context.staging?.() ?? null;
      if (!reader) {
        return {
          not_set_up: true,
          why: `The console holds no connection to staging yet: the owner sets STAGING_READ_DATABASE_URL (#${SETUP_ISSUE}).`,
          next: "Carry on without it, and say in your report what you could not check. This is already known; no report_gap is needed.",
        };
      }
      const who = context.session?.id ?? `connection:${context.caller.connectionId}`;
      const taken = pace.take(who, context.now);
      if (taken !== true) {
        throw new NotValid(`This session has made ${PACE_CALLS} reads in ${PACE_WINDOW_MS / 60_000} minutes. Send it again after ${taken.retryAt.toISOString()}.`);
      }
      try {
        const answer = await reader.read(args.sql);
        return { columns: answer.columns, rows: answer.rows, row_count: answer.rows.length, cut: answer.cut, ms: answer.ms };
      } catch (error) {
        if (error instanceof StagingUnreachable) {
          return { unreachable: true, why: error.message, next: 'Carry on without it, and call report_gap with kind "secret" and what "STAGING_READ_DATABASE_URL", so the owner is told.' };
        }
        if (!(error instanceof StagingRefused)) throw error;
        // The database's own words (a private column, the time limit), or the console's check of what Postgres planned
        // (another schema, a banned function). Not a failure of the console's.
        return {
          refused: true,
          error: error.message.slice(0, 500),
          code: error.code,
          ...(error.code === "42501" ? { readable_columns: WHAT_IS_READABLE } : {}),
          ...(error.code === "57014" ? { hint: `It ran past ${TIMEOUT_MS / 1000} seconds: narrow it with a where on an indexed column, or count instead of listing.` } : {}),
        };
      }
    },
  }),
];
