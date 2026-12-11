import { db, miss } from "../harness.mjs";

// ─── Every foreign key into chat_messages has an index (#7719) ───────────────
//
// Deleting a channel cascades to every message in it, and for each deleted
// message Postgres checks every foreign key that points at `chat_messages(id)`.
// A referencing column with no index leading with it turns that check into a
// sequential scan of its whole table per deleted message. On staging an
// officer's channel delete hit the 8 s statement timeout; a seeded local copy
// spent most of its 14.8 s on `chat_messages.reply_to_id` and
// `chat_message_important_seen.message_id`, which had none
// (20261211154347_chat_delete_fk_indexes.sql). This tier fails when a new
// foreign key into chat_messages lands without one.
//
// An index counts when its first key column is the foreign key's column and it
// is either total or partial on exactly `<column> IS NOT NULL`: the check looks
// up `= $1`, which never matches null.
//
// Exempt, because the table holds one row per chapter, so its scan costs about
// what an index lookup does. (Not `chat_channels`: direct messages are channel
// rows, so that table grows with the database.)
const EXEMPT = new Set(["chapters.chat_background_message_id"]);

try {
  const rows = (
    await db.query(
      `select c.conrelid::regclass::text as tbl,
              a.attname as col,
              cardinality(c.conkey) as nkeys,
              exists (
                select 1 from pg_index i
                 where i.indrelid = c.conrelid
                   and i.indkey[0] = c.conkey[1]
                   and (i.indpred is null
                        or pg_get_expr(i.indpred, i.indrelid) = '(' || a.attname || ' IS NOT NULL)')
              ) as indexed
         from pg_constraint c
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
        where c.contype = 'f'
          and c.confrelid = 'public.chat_messages'::regclass
        order by 1, 2`,
    )
  ).rows;

  const checks = [
    [rows.length >= 20, `found the foreign keys into chat_messages (${rows.length})`],
  ];
  for (const { tbl, col, nkeys, indexed } of rows) {
    const key = `${tbl}.${col}`;
    if (EXEMPT.has(key)) continue;
    checks.push([
      nkeys === 1 && indexed,
      nkeys === 1
        ? `${key} has an index leading with it`
        : `${key} is a single-column foreign key (it has ${nkeys}; extend this tier for composite keys)`,
    ]);
  }
  for (const key of EXEMPT) {
    checks.push([
      rows.some((r) => `${r.tbl}.${r.col}` === key),
      `exempt ${key} is still a foreign key into chat_messages (drop it from EXEMPT if not)`,
    ]);
  }

  console.log("\n=== Every foreign key into chat_messages has an index (#7719) ===");
  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#7719)`);
    }
  }
} catch (e) {
  miss();
  console.log(
    `MISS  foreign keys into chat_messages (#7719)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
