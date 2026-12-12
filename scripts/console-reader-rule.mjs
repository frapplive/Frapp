// Which columns the role `console_reader` may read (#7764).
//
// `console_reader` is the read-only role the developer console's
// `staging_query` tool logs in under on staging, so an agent can read counts,
// ids, timestamps and status codes to find a bug's root cause. Staging holds a
// real chapter, so the role reads no column a member wrote or that names a
// person: names, emails, phones, message and comment text, file names, and
// anything free text. This file is that rule, in one place:
//
// - `scripts/console-reader-grants.mjs` prints the migration's `grant select`
//   list from the live schema with it, so the next migration that grants a new
//   table's columns applies the same rule;
// - the PGlite tier `scripts/pglite/tiers/console-reader.mjs` checks every
//   column the role holds passes it, so a hand-written grant cannot slip a
//   name or a text column in.
//
// Default deny: a column is granted only when its type is one that cannot
// hold what a member wrote (ids, times, numbers, true/false, an enum's
// value), or it is text whose name says it holds a code ("status", "kind",
// ...). A name on the deny list is refused whatever its type.

/** Types that hold no free text. `USER-DEFINED` is checked apart: only an enum passes. */
const SAFE_TYPES = new Set([
  "uuid",
  "boolean",
  "smallint",
  "integer",
  "bigint",
  "numeric",
  "real",
  "double precision",
  "date",
  "interval",
  "time without time zone",
  "time with time zone",
  "timestamp without time zone",
  "timestamp with time zone",
]);

/** Array element types (information_schema's `udt_name`, less its leading `_`) that hold no free text. */
const SAFE_ELEMENTS = new Set([
  "uuid",
  "bool",
  "int2",
  "int4",
  "int8",
  "numeric",
  "date",
  "timestamptz",
  "timestamp",
]);

/** Text types: granted only under a code's name. */
const TEXT_TYPES = new Set([
  "text",
  "character varying",
  "character",
  "citext",
]);
const TEXT_ELEMENTS = new Set(["text", "varchar", "bpchar", "citext"]);

/** Text columns whose name says they hold a code, never what a member wrote. */
const CODE_NAMES = new Set([
  "status",
  "kind",
  "type",
  "state",
  "platform",
  "version",
  "role",
  "scope",
  "source",
  "source_type",
  "provider",
  "outcome",
  "category",
  "stage",
  "level",
  "visibility",
  "permissions",
  "capabilities",
  "role_ids",
  "meeting_type",
  "event_type",
  "action_type",
  "entity_type",
  "target_type",
  "subject_type",
  "error_kind",
  "failure_code",
  "limit_kind",
  "cadence",
  "model",
  "effort",
  "runtime",
  "app",
  "mime_type",
  "content_type",
]);
const CODE_PATTERNS = [
  /_status$/,
  /_kind$/,
  /_type$/,
  /_state$/,
  /_version$/,
  /_visibility$/,
  /^who_can_/,
];

/** Names refused whatever their type: secrets, a person's details, where they are, and external ids. */
const DENIED_PATTERNS = [
  /token/,
  /hash/,
  /sealed/,
  /secret/,
  /^code/,
  /_salt$/,
  /_verifier$/,
  /^ip_/,
  /email/,
  /phone/,
  /_name$/,
  /_path$/,
  /_url$/,
  /^birthday/,
  /^(lat|lng|latitude|longitude|accuracy)$/,
  /_(lat|lng|latitude|longitude|accuracy)$/,
];

/**
 * A text column named `custom_*` holds a member's own words even when the rest
 * of its name reads as a code: `user_settings.custom_status` is the status a
 * member typed, up to 80 characters.
 */
const isCodeName = (name) =>
  !name.startsWith("custom_") &&
  (CODE_NAMES.has(name) || CODE_PATTERNS.some((pattern) => pattern.test(name)));
/**
 * Tables none of whose columns is read, whatever their types: a row's mere
 * dates say something private. `birthday_posts` holds one row per member and
 * birthday (`local_date` is the member's own birthday in their time zone).
 */
const TABLES_LEFT_OUT = new Set(["birthday_posts"]);

/**
 * Text columns whose name reads as a code but which hold words a member or an
 * officer typed, with no check constraint to keep them to codes:
 * `chapter_documents.document_type` is the type's name (deliberately free
 * text, 20260831220000), and `invites.role` the invited role's name, which a
 * chapter may have made up. A new code-named text column without a check
 * constraint is worth the same look before it is granted.
 */
const COLUMNS_LEFT_OUT = new Set([
  "chapter_documents.document_type",
  "invites.role",
]);

const isDenied = (name) =>
  DENIED_PATTERNS.some((pattern) => pattern.test(name));

/**
 * Whether `console_reader` may read a column. `column` is a row of
 * `information_schema.columns`' `table_name`, `column_name`, `data_type` and `udt_name`,
 * with `is_enum` true when its type is an enum.
 *
 * @param {{ table_name: string, column_name: string, data_type: string, udt_name: string, is_enum?: boolean }} column
 * @returns {boolean}
 */
export function mayRead(column) {
  const name = column.column_name;
  if (TABLES_LEFT_OUT.has(column.table_name)) return false;
  if (COLUMNS_LEFT_OUT.has(`${column.table_name}.${name}`)) return false;
  if (isDenied(name)) return false;
  const type = column.data_type;
  if (SAFE_TYPES.has(type)) return true;
  if (type === "USER-DEFINED") return column.is_enum === true;
  if (TEXT_TYPES.has(type)) return isCodeName(name);
  if (type === "ARRAY") {
    const element = column.udt_name.replace(/^_/, "");
    if (SAFE_ELEMENTS.has(element)) return true;
    if (TEXT_ELEMENTS.has(element)) return isCodeName(name);
    return false;
  }
  // json, jsonb, tsvector, vector, bytea, inet and anything else: refused.
  return false;
}

/**
 * Every column of every table in `public`, with whether it is an enum, as
 * `mayRead` takes them, ordered by table and position. Views are left out:
 * one that is not `security_invoker` reads as its owner, so a grant on it
 * would get round the column rule.
 */
export const COLUMNS_SQL = `
  select c.table_name, c.column_name, c.data_type, c.udt_name,
         exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where t.typname = c.udt_name and n.nspname = c.udt_schema and t.typtype = 'e') as is_enum
    from information_schema.columns c
    join pg_class k on k.relname = c.table_name
    join pg_namespace s on s.oid = k.relnamespace and s.nspname = c.table_schema
   where c.table_schema = 'public' and k.relkind in ('r', 'p')
   order by c.table_name, c.ordinal_position`;
