import { db, miss } from "../harness.mjs";

// ─── Functional: what a council shares with its school (20261223051536, #8827) ─
//
// `spec/behavior/ifc-recruitment.md` § The school's page, on the functions
// the API calls:
//
//   - the school's list is the council's, with a phone number only when asked
//     for, and logs just the fields it was given;
//   - the council's own list still has no number and logs as it did;
//   - the email waits for Frapp's approval, goes once, and is tried again;
//   - a column can't be shared without the names;
//   - deleting an account takes the share to its address.
console.log("\n=== Functional: council school shares (20261223051536) ===");
try {
  const P = "c8827000-0000-4000-8000-0000000000";
  const SCHOOL = `${P}a1`;
  const CHAPTER = `${P}c1`;
  const IFC = `${P}d1`;
  const [OFFICER, DEAN] = [`${P}e1`, `${P}e2`];
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const fn = async (sql, params) => Object.values(await one(sql, params))[0];
  const refused = async (sql, params) => {
    try {
      await db.query(sql, params);
      return "accepted";
    } catch (error) {
      return error.constraint ?? error.message;
    }
  };

  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'School Page School', 'SPS', 'verified')`,
    [SCHOOL],
  );
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id) values
       ($1, 'school-page-1@example.com', 'Page Officer', gen_random_uuid()),
       ($2, 'Dean@sps-tier.edu', 'Page Dean', gen_random_uuid())`,
    [OFFICER, DEAN],
  );
  await db.query(
    `insert into chapters (id, name, university, org_archetype) values ($1, 'SP Alpha', 'SPS', 'ifc')`,
    [CHAPTER],
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype)
     values ($1, 'SP IFC', 'SPS', 'council', 'ifc', 'open_bidding', $2, 'council')`,
    [IFC, SCHOOL],
  );
  await db.query(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side) values ($1, $2, 'accepted', 'council')`,
    [IFC, CHAPTER],
  );
  await db.query(
    `insert into council_recruitment_seasons (council_id, term, opens_at, closes_at, status)
     values ($1, 'Spring 2027', now() - interval '1 day', now() + interval '30 days', 'open')`,
    [IFC],
  );
  const pnm = (
    await one(
      `insert into pnms (school_id, first_name, last_name, school_email, phone, email_verified_at, created_via)
       values ($1, 'Sam', 'Tier', 'sam@sps-tier.edu', '+15550003333', now(), 'council_registration') returning id`,
      [SCHOOL],
    )
  ).id;
  await db.query(
    `insert into pnm_council_registrations (pnm_id, council_id, term) values ($1, $2, 'Spring 2027')`,
    [pnm, IFC],
  );

  const add = (email, pieces) =>
    one(
      `insert into council_school_shares (council_id, email, pieces, created_by)
       values ($1, $2, $3, $4) returning id`,
      [IFC, email, pieces, OFFICER],
    );
  const claim = (limit = 10, id = null) =>
    fn(`select public.claim_council_school_mail($1, $2)`, [limit, id]);
  const logged = async () =>
    (
      await db.query(
        `select actor_user_id, fields from council_pnm_access_log where council_id = $1 order by id`,
        [IFC],
      )
    ).rows.map((row) => [
      row.actor_user_id === DEAN ? "dean" : "officer",
      row.fields,
    ]);
  const list = (fields) =>
    fn(`select public.council_school_list($1, $2, $3)`, [IFC, DEAN, fields]);

  const share = await add("dean@sps-tier.edu", ["numbers", "names"]);
  const waiting = [
    (await claim()).length,
    (await list(["name"])).people.length,
  ];
  await db.query(
    `update chapters set council_verified_at = now() where id = $1`,
    [IFC],
  );
  const [mail] = await claim(1, share.id);
  const again = (await claim()).length;
  await db.query(
    `update council_school_shares set mail_due_at = now() - interval '1 minute' where id = $1`,
    [share.id],
  );
  const retried = (await claim())[0]?.attempts;

  const counted = await list([]);
  const named = await list(["name", "class_year"]);
  const phones = await list(["name", "phone"]);
  const own = await fn(`select public.council_master_list($1, null, $2)`, [
    IFC,
    OFFICER,
  ]);
  const log = await logged();
  const missing = await fn(`select public.council_school_list($1, $2, $3)`, [
    CHAPTER,
    DEAN,
    ["name"],
  ]);

  const columnAlone = await refused(
    `insert into council_school_shares (council_id, email, pieces) values ($1, 'a@sps-tier.edu', array['phones'])`,
    [IFC],
  );
  const numbersAlone = await refused(
    `insert into council_school_shares (council_id, email, pieces) values ($1, 'a@sps-tier.edu', array['chapter_numbers'])`,
    [IFC],
  );
  const unknown = await refused(
    `insert into council_school_shares (council_id, email, pieces) values ($1, 'a@sps-tier.edu', array['bids'])`,
    [IFC],
  );
  const twice = await refused(
    `insert into council_school_shares (council_id, email, pieces) values ($1, 'dean@sps-tier.edu', array['numbers'])`,
    [IFC],
  );

  await add("fsl@sps-tier.edu", ["numbers"]);
  await db.query(
    `update users set deleted_at = now(), email = 'gone-8827@example.com' where id = $1`,
    [DEAN],
  );
  const left = (
    await db.query(
      `select email from council_school_shares where council_id = $1`,
      [IFC],
    )
  ).rows.map((row) => row.email);
  const grants = (
    await db.query(
      `select r.rolname || ' ' || f.name as grant
         from pg_roles r,
              (values ('public.council_master_list_data(uuid, text, boolean)'),
                      ('public.council_school_list(uuid, uuid, text[])'),
                      ('public.claim_council_school_mail(integer, uuid)')) as f(name)
        where r.rolname in ('anon', 'authenticated')
          and has_function_privilege(r.rolname, f.name, 'execute')`,
    )
  ).rows.length;

  const checks = [
    {
      name: "nothing is emailed or listed before Frapp approves the council",
      got: waiting,
      want: [0, 0],
    },
    {
      name: "the email goes once, says who shared it, and a due one is tried again",
      got: [mail?.email, mail?.shared_by, mail?.council_name, again, retried],
      want: ["dean@sps-tier.edu", "Page Officer", "SP IFC", 0, 2],
    },
    {
      name: "counts alone log nobody",
      got: [
        counted.people.length,
        log.filter(([who]) => who === "dean").length,
      ],
      want: [1, 2],
    },
    {
      name: "a phone number comes only when asked for",
      got: [
        "phone" in named.people[0],
        phones.people[0].phone,
        "phone" in own.people[0],
        own.people[0].has_phone,
      ],
      want: [false, "+15550003333", false, true],
    },
    {
      name: "each read logs what it showed",
      got: log,
      want: [
        ["dean", ["name", "class_year"]],
        ["dean", ["name", "phone"]],
        ["officer", ["name", "school_email", "class_year", "chapters"]],
      ],
    },
    {
      name: "a tenant that isn't a council has no list",
      got: missing,
      want: null,
    },
    {
      name: "a column needs its list, a piece must be known, an address is shared with once",
      got: [columnAlone, numbersAlone, unknown, twice],
      want: [
        "council_school_shares_columns_check",
        "council_school_shares_columns_check",
        "council_school_shares_pieces_check",
        "council_school_shares_address_key",
      ],
    },
    {
      name: "deleting the account takes the share to its address",
      got: left,
      want: ["fsl@sps-tier.edu"],
    },
    { name: "no signed-in role runs the functions", got: grants, want: 0 },
  ];
  for (const { name, got, want } of checks) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) miss();
    console.log(
      `${ok ? "OK   " : "MISS "} ${name}${ok ? "" : `\n        ↳ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`,
    );
  }

  await db.query(`delete from pnms where school_id = $1`, [SCHOOL]);
  await db.query(`delete from chapters where id = any($1)`, [[CHAPTER, IFC]]);
  await db.query(`delete from users where id = any($1)`, [[OFFICER, DEAN]]);
  await db.query(`delete from schools where id = $1`, [SCHOOL]);
} catch (e) {
  miss();
  console.log(
    `ERR   council school shares tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
