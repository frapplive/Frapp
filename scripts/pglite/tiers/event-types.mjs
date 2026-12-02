import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss, REPO_ROOT } from "../harness.mjs";

// ─── Event types (#3730) ─────────────────────────────────────────────────────
//
// `event_types` is reached from the API only through mocked repositories, and
// its seeding lives in a trigger, so this is the one place that SQL runs.
// What each check pins, and the edit it catches:
// - a new chapter starts with no types: the seeding trigger is gone
//   (20261120220934_stop_seeding_event_types.sql, #5776);
// - a name is unique per chapter ignoring case and outer spaces;
// - an event can't point at another chapter's type (composite foreign key);
// - deleting a type clears only `event_type_id` on its events;
// - a type written without a colour still carries one, and a colour that
//   isn't a lower-case word is refused (#6449);
// - the colour backfill (20261202040717_event_type_color_key.sql). Replay
//   runs it over an empty table, which proves nothing, so this feeds it rows:
//   each chapter's types take the eight in list order and start again at the
//   ninth, nothing else on the row moves (`updated_at` and the legacy hue
//   included), and a second run leaves an officer's pick alone.
try {
  const CH_A = "c1c1c1c1-0000-4000-8000-000000003730";
  const CH_B = "c2c2c2c2-0000-4000-8000-000000003730";
  const EV = "c3c3c3c3-0000-4000-8000-000000003730";
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH_A}', 'Types A', 'U'), ('${CH_B}', 'Types B', 'U');
  `);

  const rejects = async (sql) => {
    try {
      await db.exec(sql);
      return false;
    } catch {
      return true;
    }
  };
  const names = async (chapter) =>
    (
      await db.query(
        `select name from event_types where chapter_id = $1 order by position`,
        [chapter],
      )
    ).rows.map((r) => r.name);
  const typeId = async (chapter, name) =>
    (
      await db.query(
        `select id::text as id from event_types where chapter_id = $1 and name = $2`,
        [chapter, name],
      )
    ).rows[0]?.id;
  const checks = [];

  checks.push([
    (await names(CH_A)).length === 0,
    "a new chapter starts with no types (#5776)",
  ]);

  await db.exec(`
    insert into event_types (chapter_id, name, point_value, position) values
      ('${CH_A}', 'Brotherhood', 5, 1), ('${CH_A}', 'Social', 0, 2),
      ('${CH_B}', 'Brotherhood', 5, 1);
  `);

  checks.push([
    await rejects(
      `insert into event_types (chapter_id, name, position) values ('${CH_A}', '  social ', 9);`,
    ),
    "a chapter can't have two types of the same name, ignoring case and spaces",
  ]);

  checks.push([
    await rejects(
      `insert into event_types (chapter_id, name, position) values ('${CH_A}', E'\\t\\n ', 9);`,
    ),
    "a type name of only whitespace is refused (#4756)",
  ]);

  const colorKeys = (
    await db.query(
      `select color_key from event_types where chapter_id = $1 order by position`,
      [CH_A],
    )
  ).rows.map((r) => r.color_key);
  checks.push([
    colorKeys.length === 2 && colorKeys.every((key) => key === "amber"),
    "a type written without a colour takes the default, never null (#6449)",
  ]);
  checks.push([
    (await rejects(
      `insert into event_types (chapter_id, name, position, color_key) values ('${CH_A}', 'Formal', 9, '#F2C063');`,
    )) &&
      (await rejects(
        `insert into event_types (chapter_id, name, position, color_key) values ('${CH_A}', 'Formal', 9, null);`,
      )),
    "a colour that isn't a lower-case word, or is null, is refused (#6449)",
  ]);

  // The backfill, over rows as it will find them on staging. Put the table
  // back to how the migration meets it (no marker constraint, every row on the
  // column's default), then run the migration's own SQL.
  {
    const BACKFILL = readFileSync(
      join(
        REPO_ROOT,
        "supabase/migrations/20261202040717_event_type_color_key.sql",
      ),
      "utf8",
    );
    const EIGHT = [
      "amber",
      "coral",
      "sky",
      "pink",
      "sand",
      "lime",
      "teal",
      "green",
    ];
    const CH_C = "c4c4c4c4-0000-4000-8000-000000006449";
    const CH_D = "c5c5c5c5-0000-4000-8000-000000006449";
    const STAMP = "2026-11-01 00:00:00+00";
    // Eleven types in one chapter, listed against the order they were made
    // in, so only `position` can put them right; one carries a legacy hue.
    await db.exec(`
      insert into chapters (id, name, university) values
        ('${CH_C}', 'Types C', 'U'), ('${CH_D}', 'Types D', 'U');
      alter table event_types disable trigger trg_event_types_updated_at;
      insert into event_types (chapter_id, name, position, color, updated_at)
      select '${CH_C}', 'Type ' || n, 20 - n,
             case when n = 3 then '#F2994A' end, '${STAMP}'
      from generate_series(1, 11) as n;
      insert into event_types (chapter_id, name, position, updated_at)
      values ('${CH_D}', 'Only', 5, '${STAMP}');
      alter table event_types enable trigger trg_event_types_updated_at;
      alter table event_types drop constraint event_types_color_key_shape;
    `);
    const rowsOf = async (chapter) =>
      (
        await db.query(
          `select name, color_key, color,
                  (updated_at = '${STAMP}'::timestamptz) as untouched
             from event_types where chapter_id = $1 order by position`,
          [chapter],
        )
      ).rows;

    await db.exec(BACKFILL);
    const dealt = await rowsOf(CH_C);
    const other = await rowsOf(CH_D);
    checks.push([
      dealt.length === 11 &&
        dealt.every((row, i) => row.color_key === EIGHT[i % 8]),
      "the backfill deals the eight in list order and starts again at the ninth (#6449)",
    ]);
    checks.push([
      other.length === 1 && other[0].color_key === "amber",
      "the backfill starts each chapter from the first colour (#6449)",
    ]);
    checks.push([
      [...dealt, ...other].every((row) => row.untouched) &&
        dealt.filter((row) => row.color !== null).length === 1 &&
        dealt.find((row) => row.name === "Type 3")?.color === "#F2994A",
      "the backfill leaves updated_at and the legacy hue as they were (#6449)",
    ]);

    await db.exec(
      `update event_types set color_key = 'green' where chapter_id = '${CH_D}';`,
    );
    const afterEdit = await rowsOf(CH_D);
    checks.push([
      afterEdit[0].untouched === false,
      "the backfill hands updated_at back to its trigger (#6449)",
    ]);
    await db.exec(BACKFILL);
    checks.push([
      (await rowsOf(CH_D))[0].color_key === "green" &&
        (await rowsOf(CH_C)).every((row, i) => row.color_key === EIGHT[i % 8]),
      "a second run of the backfill keeps an officer's pick (#6449)",
    ]);
    await db.exec(`delete from chapters where id in ('${CH_C}', '${CH_D}');`);
  }

  const otherType = await typeId(CH_B, "Brotherhood");
  checks.push([
    await rejects(
      `insert into events (chapter_id, name, start_time, end_time, event_type_id)
       values ('${CH_A}', 'Cross', now(), now() + interval '1 hour', '${otherType}');`,
    ),
    "an event can't point at another chapter's type",
  ]);

  const ownType = await typeId(CH_A, "Brotherhood");
  await db.exec(`
    insert into events (id, chapter_id, name, start_time, end_time, point_value, event_type_id)
    values ('${EV}', '${CH_A}', 'Bowling', now(), now() + interval '1 hour', 5, '${ownType}');
    delete from event_types where id = '${ownType}';
  `);
  const after = (
    await db.query(
      `select event_type_id, chapter_id::text as chapter_id, point_value from events where id = $1`,
      [EV],
    )
  ).rows[0];
  checks.push([
    after &&
      after.event_type_id === null &&
      after.chapter_id === CH_A &&
      after.point_value === 5,
    "deleting a type clears only the event's type",
  ]);

  console.log("\n=== Event types (#3730) ===");
  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#3730)`);
    }
  }

  await db.exec(`delete from chapters where id in ('${CH_A}', '${CH_B}');`);
} catch (e) {
  miss();
  console.log(
    `MISS  event types (#3730)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
