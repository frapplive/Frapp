import { db, miss } from "../harness.mjs";

// ─── Functional: council events (20261224005542, #8909) ────────────────────
//
// `spec/behavior/council-events.md`, on the functions the API calls:
//
//   - each way of asking (a number, a percent of active members, roles, or
//     nothing) gives each chapter its own number;
//   - a percent is kept from the moment check-in opens, and counted again
//     when an officer changes what is asked;
//   - only a chapter the event is for counts, and only while check-in is open;
//   - a person counts once, for one chapter, and a typed name gives way to
//     the same person signing in;
//   - a role is filled by whoever holds it, or whoever the chapter chose,
//     even after they scanned;
//   - a chapter reads the events of an approved council it joined.
console.log("\n=== Functional: council events (20261224005542) ===");
try {
  const P = "c8909000-0000-4000-8000-0000000000";
  const [COUNCIL, CH_A, CH_B, CH_OUT] = ["d1", "c1", "c2", "c3"].map(
    (id) => P + id,
  );
  const PEOPLE = ["e1", "e2", "e3", "e4", "e5"].map((id) => P + id);
  const [PRES, RISK, ANNA, BEN, OLD] = PEOPLE;

  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const fn = async (sql, params) => Object.values(await one(sql, params))[0];
  const check = (name, ok, detail) => {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`FAIL  ${name}\n        ↳ ${JSON.stringify(detail)}`);
    }
  };

  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id)
     select id, 'council-events-' || n || '@example.com', name, gen_random_uuid()
       from unnest($1::uuid[], $2::text[]) with ordinality as p(id, name, n)`,
    [PEOPLE, ["Pat Reyes", "Rae Kim", "Anna Bell", "Ben Ortiz", "Olly Grad"]],
  );
  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'Council Events School', 'CES', 'verified')`,
    [`${P}a1`],
  );
  await db.query(
    `insert into chapters (id, name, university) values
       ($1, 'CE Alpha', 'CES'), ($2, 'CE Beta', 'CES'), ($3, 'CE Out', 'CES')`,
    [CH_A, CH_B, CH_OUT],
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype, council_verified_at)
     values ($1, 'CE IFC', 'CES', 'council', 'ifc', 'open_bidding', $2, 'council', now())`,
    [COUNCIL, `${P}a1`],
  );
  await db.query(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
     values ($1, $2, 'accepted', 'council'), ($1, $3, 'accepted', 'council'), ($1, $4, 'proposed', 'council')`,
    [COUNCIL, CH_A, CH_B, CH_OUT],
  );
  const role = async (name, key) =>
    (
      await one(
        `insert into roles (chapter_id, name, system_key) values ($1, $2, $3)
         on conflict (chapter_id, name) do update set system_key = excluded.system_key returning id`,
        [CH_A, name, key],
      )
    ).id;
  const LEAD = await role("Archon", "PRESIDENT");
  const RISKY = await role("risk manager", null);
  const GRAD = await role("Alumni", "ALUMNI");
  for (const [user, roles] of [
    [PRES, [LEAD]],
    [RISK, [RISKY]],
    [ANNA, []],
    [BEN, []],
    [OLD, [GRAD]],
  ]) {
    await db.query(
      `insert into members (user_id, chapter_id, role_ids) values ($1, $2, $3)`,
      [user, CH_A, roles],
    );
  }

  const event = async (kind, value, roles = [], chapters = null) =>
    (
      await one(
        `insert into council_events (council_id, name, starts_at, ends_at, need_kind, need_value, need_roles, chapter_ids)
         values ($1, 'Round table', now(), now() + interval '1 hour', $2, $3, $4, $5) returning id`,
        [COUNCIL, kind, value, roles, chapters],
      )
    ).id;
  const open = (id) =>
    db.query(
      `update council_events set check_in_until = now() + interval '4 hours',
              check_in_opened_at = coalesce(check_in_opened_at, now()) where id = $1`,
      [id],
    );
  const counts = async (id) =>
    Object.fromEntries(
      (
        await db.query(`select * from council_event_counts(array[$1::uuid])`, [
          id,
        ])
      ).rows.map((row) => [
        row.chapter_id,
        [row.needed, row.here, row.people].join("/"),
      ]),
    );
  const scan = (id, chapter, user, name = null, asRole = null) =>
    fn(`select council_event_check_in($1, $2, $3, $4, $5)`, [
      id,
      chapter,
      user,
      name,
      asRole,
    ]);

  const NUMBER = await event("number", 2);
  let now = await counts(NUMBER);
  check(
    "a number is asked of each chapter that joined, and no other",
    now[CH_A] === "2/0/0" && now[CH_B] === "2/0/0" && !(CH_OUT in now),
    now,
  );
  check(
    "nobody checks in before it opens",
    (await scan(NUMBER, CH_A, ANNA)).refused === "closed",
  );
  await open(NUMBER);
  check(
    "a chapter that hasn't joined can't be counted",
    (await scan(NUMBER, CH_OUT, null, "Someone")).refused === "chapter",
  );
  const typed = await scan(NUMBER, CH_A, null, "  anna   bell ");
  check("a typed name goes on the sheet", typed.already === false, typed);
  const signed = await scan(NUMBER, CH_A, ANNA);
  const sheet = await fn(`select council_event_sheet($1, $2)`, [NUMBER, CH_A]);
  check(
    "signing in takes the place of the name they typed",
    signed.already === false && sheet.length === 1 && sheet[0].typed === false,
    sheet,
  );
  const again = await scan(NUMBER, CH_A, ANNA);
  const retyped = await scan(NUMBER, CH_A, null, "ANNA BELL");
  check(
    "a second scan, or typing the name of someone here, changes nothing",
    again.already && retyped.already && again.id === signed.id,
    { again, retyped },
  );
  await scan(NUMBER, CH_A, null, "Cam Rusk");
  now = await counts(NUMBER);
  check("both count for their chapter", now[CH_A] === "2/2/2", now);
  await db.query(
    `update council_events set check_in_until = now() - interval '1 second' where id = $1`,
    [NUMBER],
  );
  check(
    "nobody checks in once it closes",
    (await scan(NUMBER, CH_A, BEN)).refused === "closed",
  );

  // Four active, one alumnus: 80% is 3.2, so 4.
  const PERCENT = await event("percent", 80, [], [CH_A]);
  now = await counts(PERCENT);
  check(
    "a percent is of active members, rounded up, for the picked chapters only",
    now[CH_A] === "4/0/0" && !(CH_B in now),
    now,
  );
  await open(PERCENT);
  await db.query(`delete from members where chapter_id = $1 and user_id = $2`, [
    CH_A,
    BEN,
  ]);
  check(
    "it is kept from when check-in opened",
    (await counts(PERCENT))[CH_A] === "4/0/0",
  );
  await db.query(`update council_events set chapter_ids = $2 where id = $1`, [
    PERCENT,
    [CH_A, CH_B],
  ]);
  now = await counts(PERCENT);
  check(
    "adding a chapter leaves what the others were asked alone",
    now[CH_A] === "4/0/0" && now[CH_B] === "0/0/0",
    now,
  );
  await db.query(
    `update council_events set need_value = 50, chapter_ids = $2 where id = $1`,
    [PERCENT, [CH_A]],
  );
  check(
    "and counted again when what is asked changes",
    (await counts(PERCENT))[CH_A] === "2/0/0",
  );

  const ROLES = await event("roles", null, [
    "President",
    "Risk manager",
    "Social chair",
  ]);
  await open(ROLES);
  await scan(ROLES, CH_A, PRES);
  await scan(ROLES, CH_A, RISK);
  await scan(ROLES, CH_A, ANNA);
  now = await counts(ROLES);
  check(
    "a role is filled by its key or its name, and people without one still show",
    now[CH_A] === "3/2/3",
    now,
  );
  const seen = async (user) =>
    (
      await fn(`select chapter_council_events($1, $2, $3)`, [CH_A, user, ROLES])
    )[0];
  check(
    "a role nobody holds is open",
    JSON.stringify((await seen(ANNA)).open_roles) === '["Social chair"]',
  );
  await db.query(
    `select set_chapter_council_role($1, 'Social chair', $2, $3)`,
    [CH_A, ANNA, PRES],
  );
  now = await counts(ROLES);
  const anna = await seen(ANNA);
  check(
    "choosing someone who already scanned fills it",
    now[CH_A] === "3/3/3" &&
      anna.open_roles.length === 0 &&
      anna.my_roles[0] === "Social chair",
    { now, anna },
  );
  await scan(ROLES, CH_B, null, "Dee Fox", "Risk manager");
  await scan(ROLES, CH_B, null, "Eli Fox", "Not asked for");
  now = await counts(ROLES);
  check("a typed name says which role", now[CH_B] === "3/1/2", now);

  // Asked for people first, then for roles, with officers already here.
  const LATER = await event("number", 2);
  await open(LATER);
  await scan(LATER, CH_A, PRES);
  await scan(LATER, CH_A, RISK);
  await db.query(
    `update council_events set need_kind = 'roles', need_value = null,
            need_roles = '{President,Risk manager,Historian}' where id = $1`,
    [LATER],
  );
  now = await counts(LATER);
  check(
    "whoever is already here fills the roles asked for later",
    now[CH_A] === "3/2/2",
    now,
  );
  await scan(LATER, CH_A, null, "Anna Bell", "Historian");
  await scan(LATER, CH_A, ANNA);
  now = await counts(LATER);
  check(
    "someone who typed their role keeps it once they sign in",
    now[CH_A] === "3/3/3",
    now,
  );
  await db.query(
    `update council_chapters set status = 'ended' where council_id = $1 and chapter_id = $2`,
    [COUNCIL, CH_B],
  );
  const left = await scan(LATER, CH_B, null, "Gia Fox");
  check(
    "a chapter that left after check-in opened can still check in",
    left.refused === undefined && CH_B in (await counts(LATER)),
    left,
  );
  await db.query(
    `update council_chapters set status = 'accepted' where council_id = $1 and chapter_id = $2`,
    [COUNCIL, CH_B],
  );
  await db.query(`delete from council_events where id = $1`, [LATER]);

  await db.query(
    `insert into council_event_going (event_id, chapter_id, user_id, picked_by, cant) values
       ($1, $2, $3, $4, false), ($1, $2, $5, $4, true)`,
    [ROLES, CH_A, ANNA, PRES, RISK],
  );
  const mine = await seen(ANNA);
  check(
    "a chapter sees who it picked, less who can't make it",
    mine.going === 1 && mine.my_pick.cant === false && !!mine.my_check_in_at,
    mine,
  );
  const listed = (chapter) =>
    fn(`select chapter_council_events($1, $2)`, [chapter, ANNA]);
  check(
    "a chapter reads only the events meant for it, once it joined",
    (await listed(CH_A)).length === 3 &&
      (await listed(CH_B)).length === 2 &&
      (await listed(CH_OUT)).length === 0,
  );
  await db.query(
    `update chapters set council_verified_at = null where id = $1`,
    [COUNCIL],
  );
  check(
    "and none from a council that isn't approved",
    (await listed(CH_A)).length === 0,
  );

  await db.query(`delete from chapters where id = any($1)`, [
    [COUNCIL, CH_A, CH_B, CH_OUT],
  ]);
  await db.query(`delete from users where id = any($1)`, [PEOPLE]);
  await db.query(`delete from schools where id = $1`, [`${P}a1`]);
} catch (e) {
  miss();
  console.log(
    `ERR   council events tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
