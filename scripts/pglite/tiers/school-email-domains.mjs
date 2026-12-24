import { db, miss } from "../harness.mjs";
import { readList } from "../../school-email-domains.mjs";

// ─── Functional: the list of school addresses (20261224004742, #8915) ───────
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
  "\n=== Functional: the list of school addresses (20261224004742) ===",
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
        name: "a domain that left the list goes, and staff's stay",
        got: afterShorter,
        want: [list["mit.edu"].map((name) => `mit.edu ${name}`), 1],
      },
    ];
  } finally {
    await db.exec("rollback");
  }

  checks.push(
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
           and p.proname in ('apply_school_email_domains', 'schools_for_email_domain',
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
