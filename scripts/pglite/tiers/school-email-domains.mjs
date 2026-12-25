import { db, miss } from "../harness.mjs";
import { readList } from "../../school-email-domains.mjs";

// ─── Functional: the list of school addresses (20261224030340, #8915) ───────
//
// What the list in the repo does once a migration applies it:
//
//   - the table holds exactly what the file says, so an edit to the file with
//     no migration that applies it fails here;
//   - an address several campuses share proves each of them, a campus's own
//     subdomain proves that campus alone, and a graduate's address proves none;
//   - a school with no domain takes a `.edu` that is no other school's;
//   - applying the list again changes nothing, applying a shorter one drops
//     what left it, and a domain staff gave a school is never taken away.
//
// Everything that writes runs in a transaction that is rolled back.
console.log(
  "\n=== Functional: the list of school addresses (20261224030340) ===",
);
try {
  const one = async (sql, params = []) =>
    Object.values((await db.query(sql, params)).rows[0] ?? {})[0] ?? null;
  const list = readList();
  const pairs = async () =>
    one(`
      select coalesce(jsonb_agg(d.domain || ' ' || s.directory_university
                                order by d.domain collate "C", s.directory_university collate "C"), '[]')
        from school_email_domains d join schools s on s.id = d.school_id
       where d.verified_via = 'edu_match' and d.status = 'verified'`);
  const wanted = Object.entries(list)
    .flatMap(([domain, names]) => names.map((name) => `${domain} ${name}`))
    .sort();
  const idOf = (name) =>
    one("select id from schools where directory_university = $1", [name]);
  const schoolsFor = (host) =>
    one(
      `select coalesce(jsonb_agg(s.directory_university order by s.directory_university collate "C"), '[]')
         from public.schools_for_email_domain($1) f(id) join schools s on s.id = f.id`,
      [host],
    );
  const takes = (school, host) =>
    one("select public.school_takes_email_domain($1, $2)", [school, host]);
  const apply = (value) =>
    one("select public.apply_school_email_domains($1::jsonb)", [
      JSON.stringify(value),
    ]);

  const held = (await pairs()).sort();
  const [sharedDomain, sharedNames] = Object.entries(list).find(
    ([, names]) => names.length > 1,
  );
  const RPI = "Rensselaer Polytechnic Institute";
  const rpi = await idOf(RPI);

  await db.exec("begin");
  let checks;
  try {
    const bare = await one(
      "insert into schools (name, short_name) values ('List Tier School', 'LTS') returning id",
    );
    const bareTakes = [
      await takes(bare, "list-tier.edu"),
      await takes(bare, "rpi.edu"),
      await takes(bare, "alumni.list-tier.edu"),
      await takes(bare, "list-tier.com"),
    ];
    // A code at a school with no domain goes out and is typed as at any other.
    const student = await one(
      `insert into users (supabase_auth_id, email, display_name)
       values (gen_random_uuid(), 'lister@example.com', 'List Tier') returning id`,
    );
    const start = (school, email) =>
      one(
        `select public.start_school_email_verification(
           $1, $2, $3, 'salt', 'hash', null, 600, 3600, 5, 20, 10, 0)`,
        [student, school, email],
      );
    const sent = await start(bare, "s@mail.list-tier.edu");
    const typed = await one(
      "select public.confirm_school_email_verification($1, $2, $3, 'hash', 5)",
      [student, bare, sent.id],
    );
    const codes = [
      sent.ok,
      typed.ok,
      (await start(bare, "s@rpi.edu")).reason,
      (await start(bare, "s@gmail.com")).reason,
    ];

    // Someone who signs in with their school address has proved it already.
    const signer = await one(
      `insert into users (supabase_auth_id, email, display_name)
       values (gen_random_uuid(), 'signer@example.com', 'Sign In') returning id`,
    );
    const hold = (user, school, email) =>
      one("select public.hold_school_address($1, $2, $3, 'sso')", [
        user,
        school,
        email,
      ]);
    const bySignIn = [
      (await hold(signer, rpi, "signer@gmail.com")).reason,
      (await hold(signer, rpi, "Signer@RPI.edu")).ok,
      await one(
        "select verified_via || ' ' || verified_email from school_members where school_id = $1 and user_id = $2",
        [rpi, signer],
      ),
      (await hold(student, rpi, "signer@rpi.edu")).reason,
    ];

    // What approving would add: the whole domain, or only the host where
    // another school is beside it or staff refused the whole.
    const adds = (email) =>
      one("select public.school_domain_to_add($1, $2)", [bare, email]);
    const beside = await one(
      "insert into schools (name, short_name) values ('Beside Tier School', 'BTS') returning id",
    );
    await db.query(
      "select public.verify_school_domain($1, 'west.list-system.edu', true, 'staff', null)",
      [beside],
    );
    const added = [
      await adds("s@mail.list-tier.edu"),
      await adds("s@east.list-system.edu"),
      await adds("s@west.list-system.edu"),
    ];
    await db.query(
      `insert into school_email_domains (school_id, domain, status)
       values ($1, 'list-refused.edu', 'rejected')`,
      [bare],
    );
    const other = await one(
      "insert into schools (name, short_name) values ('Other Tier School', 'OTS') returning id",
    );
    const refused = [
      await takes(bare, "list-refused.edu"),
      await takes(bare, "cs.list-refused.edu"),
      await adds("s@cs.list-refused.edu"),
      await takes(other, "list-refused.edu"),
    ];

    const again = await apply(list);
    const afterAgain = (await pairs()).sort();

    // Staff gave a listed domain to a school the list doesn't name.
    await db.query("delete from school_email_domains where domain = 'rpi.edu'");
    await db.query(
      "select public.verify_school_domain($1, 'rpi.edu', true, 'staff', null)",
      [bare],
    );
    await apply(list);
    const staffKept = await one(
      "select jsonb_agg(school_id) from school_email_domains where domain = 'rpi.edu' and status = 'verified'",
    );

    // Nor does a shared one go to its campuses, and a pair staff refused
    // stays refused, and a row staff made exact stays exact.
    const firstCampus = await idOf(sharedNames[0]);
    await db.query("delete from school_email_domains where domain = $1", [
      sharedDomain,
    ]);
    await db.query(
      "select public.verify_school_domain($1, $2, false, 'staff', null)",
      [bare, sharedDomain],
    );
    await db.query("delete from school_email_domains where domain = 'mit.edu'");
    await db.query(
      `insert into school_email_domains (school_id, domain, status)
       select id, 'mit.edu', 'rejected' from schools where directory_university = $1`,
      [list["mit.edu"][0]],
    );
    await db.query(
      "delete from school_email_domains where domain = 'yale.edu'",
    );
    await db.query(
      `select public.verify_school_domain(id, 'yale.edu', false, 'staff', null)
         from schools where directory_university = 'Yale University'`,
    );
    await apply(list);
    const staffStands = [
      await one("select public.school_accepts_email_domain($1, $2)", [
        firstCampus,
        sharedDomain,
      ]),
      await one(
        "select jsonb_agg(status) from school_email_domains where domain = 'mit.edu'",
      ),
      await one(
        "select jsonb_agg(include_subdomains) from school_email_domains where domain = 'yale.edu'",
      ),
    ];
    await db.query("delete from school_email_domains where domain = 'mit.edu'");
    await apply({ "mit.edu": list["mit.edu"] });
    const afterShorter = [
      await pairs(),
      await one(
        "select count(*)::int from school_email_domains where verified_via = 'staff' and school_id = $1",
        [bare],
      ),
    ];

    checks = [
      {
        name: "the table holds exactly what the list says",
        got: [held.length, JSON.stringify(held) === JSON.stringify(wanted)],
        want: [wanted.length, true],
      },
      {
        name: "a school with no domain takes a .edu that is nobody's, and no other",
        got: bareTakes,
        want: [true, false, false, false],
      },
      {
        name: "applying the list again changes nothing",
        got: [again, JSON.stringify(afterAgain) === JSON.stringify(held)],
        want: [wanted.length, true],
      },
      {
        name: "a domain staff gave a school stays with it",
        got: staffKept,
        want: [bare],
      },
      {
        name: "a shared domain staff gave elsewhere, a refused pair and an exact one all stand",
        got: staffStands,
        want: [false, ["rejected"], [false]],
      },
      {
        name: "a code works at a school with no domain, for its own .edu only",
        got: codes,
        want: [true, true, "wrong_domain", "wrong_domain"],
      },
      {
        name: "a sign-in's own school address is held without a code, and one account holds it",
        got: bySignIn,
        want: [
          "school_not_verifiable",
          true,
          "sso signer@rpi.edu",
          "address_taken",
        ],
      },
      {
        name: "approving adds the whole domain, or the host beside another school's",
        got: added,
        want: ["list-tier.edu", "east.list-system.edu", null],
      },
      {
        name: "a domain staff refused a school is refused to that school alone",
        got: refused,
        want: [false, false, null, true],
      },
      {
        name: "a domain that left the list goes, and staff's stay",
        got: afterShorter,
        want: [list["mit.edu"].map((name) => `mit.edu ${name}`), 2],
      },
    ];
  } finally {
    await db.exec("rollback");
  }

  checks.push(
    {
      name: "a graduate's host is known however it is spelled, and none is listed",
      got: [
        await one(
          `select jsonb_agg(public.is_alumni_email_domain(d) order by n) from unnest(array[
             'alumni.a.edu', 'mail.alum.a.edu', 'gsbalum.a.edu', 'my-alumni.a.edu',
             'aya.yale.edu', 'post.harvard.edu', 'calumet.purdue.edu', 'yale.edu'
           ]) with ordinality t(d, n)`,
        ),
        await one(
          "select coalesce(jsonb_agg(d), '[]') from jsonb_object_keys($1::jsonb) d where public.is_alumni_email_domain(d)",
          [JSON.stringify(list)],
        ),
      ],
      want: [[true, true, true, true, true, true, false, false], []],
    },
    {
      name: "a shared address proves every campus that uses it",
      got: await schoolsFor(sharedDomain),
      want: [...sharedNames].sort(),
    },
    {
      name: "a campus's own subdomain proves that campus alone",
      got: [
        await schoolsFor("student.d.umn.edu"),
        (await schoolsFor("umn.edu")).includes(
          "University of Minnesota Duluth",
        ),
      ],
      want: [["University of Minnesota Duluth"], false],
    },
    {
      name: "a student's subdomain proves the school, a graduate's doesn't",
      got: [
        await schoolsFor("student.rpi.edu"),
        await schoolsFor("alumni.rpi.edu"),
        await takes(rpi, "alum.rpi.edu"),
      ],
      want: [[RPI], [], false],
    },
    {
      name: "no client role may call its functions",
      got: await one(`
        select coalesce(jsonb_agg(r.rolname || ' ' || p.proname), '[]')
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          cross join pg_roles r
         where n.nspname = 'public'
           and p.proname in ('apply_school_email_domains', 'schools_for_email_domain', 'hold_school_address',
                             'school_takes_email_domain', 'school_domain_to_add')
           and r.rolname in ('anon', 'authenticated')
           and has_function_privilege(r.rolname, p.oid, 'execute')`),
      want: [],
    },
  );

  for (const { name, got, want } of checks) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) miss();
    console.log(`${ok ? "OK   " : "MISS "} ${name}`);
    if (!ok) {
      console.log(
        `        ↳ expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`,
      );
    }
  }
} catch (e) {
  miss();
  console.log(
    `MISS  the list of school addresses (#8915)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
