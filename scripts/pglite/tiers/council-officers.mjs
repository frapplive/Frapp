import { db, miss } from "../harness.mjs";

// ─── Functional: a council's list of officers (council_officers.sql, #8921) ─
//
// `spec/behavior/council-officers.md`, on the functions the API calls:
//
//   - the officer roles every chapter has, and the exec board, fill
//     themselves in; any other job waits for an answer;
//   - a matched role shows whoever holds it now, never someone chosen only
//     for an event;
//   - "we don't have this" isn't the same as no answer;
//   - only an approved council reads it, and only for chapters in it now;
//   - someone who keeps their email back is marked, and forgotten with their
//     account.
console.log("\n=== Functional: council officers (#8921) ===");
try {
  const P = "c8921000-0000-4000-8000-0000000000";
  const [COUNCIL, CH_A, CH_B] = ["d1", "c1", "c2"].map((id) => P + id);
  const PEOPLE = ["e1", "e2", "e3", "e4", "e5"].map((id) => P + id);
  const [PRES, TREAS, RUSH, ANNA, OLD] = PEOPLE;
  const JOBS = ["Exec board", "President", "Recruitment chair", "Risk manager"];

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
     select id, 'council-officers-' || n || '@example.com', name, gen_random_uuid()
       from unnest($1::uuid[], $2::text[]) with ordinality as p(id, name, n)`,
    [PEOPLE, ["Pat Reyes", "Tess Kim", "Remy Bell", "Anna Ortiz", "Olly Grad"]],
  );
  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'Council Officers School', 'COS', 'verified')`,
    [`${P}a1`],
  );
  await db.query(
    `insert into chapters (id, name, university) values ($1, 'CO Alpha', 'COS'), ($2, 'CO Beta', 'COS')`,
    [CH_A, CH_B],
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype, council_verified_at)
     values ($1, 'CO IFC', 'COS', 'council', 'ifc', 'open_bidding', $2, 'council', now())`,
    [COUNCIL, `${P}a1`],
  );
  await db.query(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
     values ($1, $2, 'accepted', 'council'), ($1, $3, 'accepted', 'council')`,
    [COUNCIL, CH_A, CH_B],
  );
  const tier = async (name, position) =>
    (
      await one(
        `insert into role_tiers (chapter_id, name, position) values ($1, $2, $3) returning id`,
        [CH_A, name, position],
      )
    ).id;
  const TOP = await tier("CO Exec", 1);
  const CHAIRS = await tier("CO Chairs", 2);
  const role = async (name, key, tierId) =>
    (
      await one(
        `insert into roles (chapter_id, name, system_key, tier_id) values ($1, $2, $3, $4)
         on conflict (chapter_id, name) do update
           set system_key = excluded.system_key, tier_id = excluded.tier_id returning id`,
        [CH_A, name, key, tierId],
      )
    ).id;
  const ARCHON = await role("Archon", "PRESIDENT", TOP);
  const PURSE = await role("Purser", "TREASURER", TOP);
  const RUSHY = await role("Rush chair", null, CHAIRS);
  const RUSHY2 = await role("Rush co-chair", null, CHAIRS);
  const GRAD = await role("Alumni", "ALUMNI", null);
  for (const [user, roles] of [
    [PRES, [ARCHON]],
    [TREAS, [PURSE]],
    [RUSH, [RUSHY, RUSHY2]],
    [ANNA, []],
    [OLD, [GRAD]],
  ]) {
    await db.query(
      `insert into members (user_id, chapter_id, role_ids) values ($1, $2, $3)`,
      [user, CH_A, roles],
    );
  }

  const list = async (chapter = CH_A) =>
    Object.fromEntries(
      (await fn(`select council_officers($1, $2)`, [COUNCIL, JOBS]))
        .filter((row) => row.chapter_id === chapter)
        .map((row) => [row.job, row]),
    );
  const match = (label, roles, none = false) =>
    db.query(`select match_chapter_council_role($1, $2, $3, $4, $5)`, [
      CH_A,
      label,
      roles,
      none,
      PRES,
    ]);
  const choose = (label, user) =>
    db.query(`select set_chapter_council_role($1, $2, $3, $4)`, [
      CH_A,
      label,
      user,
      PRES,
    ]);
  const holders = async (label) =>
    (
      await db.query(`select * from council_role_holders($1, $2)`, [
        CH_A,
        [label],
      ])
    ).rows;

  let now = await list();
  check(
    "the president and the exec board fill themselves in, under the chapter's own names",
    now.President.state === "own" &&
      now.President.people[0].user_id === PRES &&
      now.President.people[0].title === "Archon" &&
      now["Exec board"].people
        .map((p) => p.user_id)
        .sort()
        .join() === [PRES, TREAS].join(),
    now,
  );
  const matches = await fn(`select chapter_council_matches($1, $2)`, [
    CH_A,
    JOBS,
  ]);
  check(
    "a chapter reads its jobs in order, and every role but the ones everyone holds",
    matches.jobs.map((j) => j.job).join() === JOBS.join() &&
      matches.jobs[0].role_ids.length === 2 &&
      matches.jobs[2].state === "open" &&
      matches.roles
        .map((r) => r.name)
        .slice(0, 2)
        .join() === "Archon,Purser" &&
      !matches.roles.some((r) => r.name === "Alumni") &&
      matches.roles[0].people.join() === "Pat Reyes",
    matches,
  );
  const self = (user) =>
    one(`select * from council_officer_self($1, $2, $3)`, [CH_A, user, JOBS]);
  check(
    "only someone who does a job is one of its officers",
    (await self(PRES)).officer === true &&
      (await self(PRES)).email_shared === true &&
      (await self(ANNA)).officer === false,
  );
  check(
    "a job no role is named for waits for an answer",
    now["Recruitment chair"].state === "open" &&
      now["Recruitment chair"].people.length === 0,
    now["Recruitment chair"],
  );

  await choose("Recruitment chair", ANNA);
  now = await list();
  check(
    "someone chosen for an event isn't in the council's list",
    now["Recruitment chair"].state === "open" &&
      (await holders("Recruitment chair"))[0].chosen === true,
    now["Recruitment chair"],
  );
  await match("Recruitment chair", [], true);
  check(
    "saying there is no such role keeps the person chosen for an event",
    (await list())["Recruitment chair"].state === "none" &&
      (await holders("Recruitment chair"))[0]?.user_id === ANNA,
  );
  await match("Recruitment chair", []);
  check(
    "and so does taking that back",
    (await list())["Recruitment chair"].state === "open" &&
      (await holders("Recruitment chair"))[0]?.user_id === ANNA,
  );
  await db.query(
    `insert into council_events (id, council_id, name, starts_at, ends_at, need_kind, need_roles)
     values ($1, $2, 'CO Roundtable', now() - interval '3 hours', now() - interval '1 hour', 'roles', $3)`,
    [`${P}f1`, COUNCIL, ["Recruitment chair"]],
  );
  await db.query(
    `insert into council_event_check_ins (event_id, chapter_id, user_id, roles)
     values ($1, $2, $3, $4)`,
    [`${P}f1`, CH_A, ANNA, ["Recruitment chair"]],
  );
  await match("Recruitment chair", [RUSHY, RUSHY2]);
  check(
    "matching a role takes nothing from whoever came to an event",
    (
      await one(
        `select roles from council_event_check_ins where event_id = $1`,
        [`${P}f1`],
      )
    ).roles[0] === "Recruitment chair",
  );
  now = await list();
  check(
    "a match shows each holder once, with every role that makes them one",
    now["Recruitment chair"].state === "matched" &&
      now["Recruitment chair"].people.length === 1 &&
      now["Recruitment chair"].people[0].title === "Rush chair, Rush co-chair",
    now["Recruitment chair"],
  );
  const filled = await holders("Recruitment chair");
  check(
    "and takes the place of whoever was chosen for an event",
    filled.length === 1 && filled[0].user_id === RUSH && !filled[0].chosen,
    filled,
  );
  await choose("Recruitment chair", ANNA);
  await choose("Recruitment chair", null);
  now = await list();
  check(
    "clearing an event's choice keeps the match",
    now["Recruitment chair"].state === "matched",
    now["Recruitment chair"],
  );
  await db.query(
    `update members set role_ids = '{}' where chapter_id = $1 and user_id = $2`,
    [CH_A, RUSH],
  );
  await db.query(
    `update members set role_ids = $3 where chapter_id = $1 and user_id = $2`,
    [CH_A, ANNA, [RUSHY]],
  );
  now = await list();
  check(
    "a new holder shows with nothing changed in the match",
    now["Recruitment chair"].people.map((p) => p.user_id).join() === ANNA,
    now["Recruitment chair"],
  );

  await match("Risk manager", [], true);
  now = await list();
  check(
    "saying there is none is an answer, and nobody fills it",
    now["Risk manager"].state === "none" &&
      (await holders("Risk manager")).length === 0,
    now["Risk manager"],
  );
  await match("President", [], true);
  check(
    "even for a role every chapter has",
    (await list()).President.state === "none",
  );
  await match("President", []);
  check(
    "and clearing it goes back to the chapter's own",
    (await list()).President.state === "own",
  );
  await match("Risk manager", [RUSHY2]);
  await db.query(`delete from roles where id = $1`, [RUSHY2]);
  check(
    "a match to a deleted role waits for an answer again",
    (await list())["Risk manager"].state === "open",
  );

  await db.query(
    `insert into chapter_council_email_off (chapter_id, user_id) values ($1, $2)`,
    [CH_A, PRES],
  );
  now = await list();
  check(
    "someone who keeps their email back is marked, and nobody else",
    (await self(PRES)).email_shared === false &&
      now.President.people[0].email_off === true &&
      now["Exec board"].people.filter((p) => p.email_off).length === 1,
    now["Exec board"],
  );

  check(
    "a chapter with no roles is still listed",
    (await list(CH_B))["Risk manager"].state === "open",
  );
  await db.query(
    `update council_chapters set status = 'ended' where council_id = $1 and chapter_id = $2`,
    [COUNCIL, CH_A],
  );
  check(
    "a chapter that left is gone at once",
    Object.keys(await list()).length === 0,
  );
  await db.query(
    `update council_chapters set status = 'accepted' where council_id = $1`,
    [COUNCIL],
  );
  await db.query(
    `update chapters set council_verified_at = null where id = $1`,
    [COUNCIL],
  );
  check(
    "a council that isn't approved reads nobody",
    (await fn(`select council_officers($1, $2)`, [COUNCIL, JOBS])).length === 0,
  );

  await choose("Recruitment chair", PRES);
  await choose("Social chair", PRES);
  await db.query(`update users set deleted_at = now() where id = $1`, [PRES]);
  const kept = (
    await db.query(
      `select label, user_id from chapter_council_roles where chapter_id = $1 order by label`,
      [CH_A],
    )
  ).rows;
  check(
    "a deleted account takes its choices and its switch, not the chapter's matches",
    kept.every((row) => row.user_id === null) &&
      kept.some((row) => row.label === "recruitment chair") &&
      !kept.some((row) => row.label === "social chair") &&
      Number(
        (await one(`select count(*) as n from chapter_council_email_off`)).n,
      ) === 0,
    kept,
  );

  await db.query(`delete from chapters where id = any($1)`, [
    [COUNCIL, CH_A, CH_B],
  ]);
  await db.query(`delete from users where id = any($1)`, [PEOPLE]);
  await db.query(`delete from schools where id = $1`, [`${P}a1`]);
} catch (e) {
  miss();
  console.log(
    `ERR   council officers tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
