import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss } from "../harness.mjs";

// ─── The exec board may connect AI apps (20261229164836, #9371) ─────────────
//
// `ai:connect` reaches a chapter's top tier and nobody else, a role that has it
// switched off by hand keeps it off, and a council's tiers are left alone. The
// top tier here is at 2, as it is once a chapter deletes the one above. Run
// again over chapters made here, because the migration first ran on none.
console.log(
  "\n=== Functional: ai:connect for the exec board (20261229164836) ===",
);
try {
  const CH = "a9371000-0000-4000-8000-0000000000c1";
  const COUNCIL = "a9371000-0000-4000-8000-0000000000c2";
  const id = (n) => `a9371000-0000-4000-8000-0000000001${n}`;
  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Nine', 'U');
    insert into schools (id, name, short_name) values ('${id("21")}', 'U9371', 'U9');
    insert into chapters (id, name, university, kind, council_type,
                          recruitment_model, council_school_id, org_archetype)
      values ('${COUNCIL}', 'Council', 'U', 'council', 'ifc', 'open_bidding',
              '${id("21")}', 'council');
    insert into role_tiers (id, chapter_id, position, name, permissions) values
      ('${id("01")}', '${CH}', 2, 'Cabinet', '{members:view}'),
      ('${id("02")}', '${CH}', 3, 'Members', '{members:view}'),
      ('${id("03")}', '${COUNCIL}', 1, 'Officers', '{members:view}');
    insert into roles (id, chapter_id, name, tier_id, permission_overrides, permissions) values
      ('${id("11")}', '${CH}', 'Chair', '${id("01")}', '{}', '{}'),
      ('${id("12")}', '${CH}', 'Quiet', '${id("01")}', '{"ai:connect": false}', '{}'),
      ('${id("13")}', '${CH}', 'Active', '${id("02")}', '{}', '{}'),
      ('${id("14")}', '${COUNCIL}', 'Delegate', '${id("03")}', '{}', '{}');
  `);
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261229164836_ai_connect_exec_board.sql",
    ),
    "utf8",
  );
  await db.exec(sql);
  await db.exec(sql);

  const holders = (
    await db.query(
      `select name from roles
        where chapter_id in ('${CH}', '${COUNCIL}')
          and 'ai:connect' = any (permissions) order by name`,
    )
  ).rows.map(({ name }) => name);
  const times = (
    await db.query(
      `select cardinality(array_positions(permissions, 'ai:connect')) as n
         from role_tiers where id = '${id("01")}'`,
    )
  ).rows[0].n;
  for (const [ok, name] of [
    [
      holders.join() === "Chair",
      `only the top tier's role holds it, not one switched off (${holders.join()})`,
    ],
    [Number(times) === 1, "applied twice, the tier lists it once"],
  ]) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#9371)`);
    }
  }
  await db.exec(`
    delete from chapters where id in ('${CH}', '${COUNCIL}');
    delete from schools where id = '${id("21")}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  ai:connect for the exec board (#9371)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
