import { db, miss } from "../harness.mjs";

// ─── The schools an address belongs to (#7767) ───────────────────────────────
//
// `school_ids_for_email` is called from the API only through a faked
// repository, so this is where its rule runs. It must answer exactly what
// `school_accepts_email_domain` accepts (both ask `schools_for_email_domain`). What each check pins, and the edit
// it catches:
// - a verified domain matches itself, case and spaces aside;
// - a parent domain matches a subdomain only when it includes subdomains, and
//   a school's own subdomain beats the parent it sits under (#8915);
// - a domain that isn't verified matches nobody, and neither does a lookalike
//   (`otheruni.edu` is not under `uni.edu`) or an address with no domain;
// - only the service role may run it.
try {
  const id = (n) => `f1f1f1f1-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const WIDE = id(1);
  const EXACT = id(2);
  const PROPOSED = id(3);
  await db.exec(`
    insert into schools (id, name, short_name) values
      ('${WIDE}', 'Email lookup wide', 'elw'),
      ('${EXACT}', 'Email lookup exact', 'ele'),
      ('${PROPOSED}', 'Email lookup proposed', 'elp');
    insert into school_email_domains (school_id, domain, include_subdomains, status) values
      ('${WIDE}', 'lookup-uni.edu', true, 'verified'),
      ('${EXACT}', 'cs.lookup-uni.edu', false, 'verified'),
      ('${PROPOSED}', 'lookup-other.edu', false, 'proposed');
  `);

  const schoolsFor = async (email) =>
    (
      await db.query(
        `select coalesce(array_agg(s order by s), '{}') as ids
           from public.school_ids_for_email($1) s`,
        [email],
      )
    ).rows[0].ids;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort());

  const checks = [
    [
      same(await schoolsFor(" Alice@CS.Lookup-Uni.edu "), [EXACT]) &&
        same(await schoolsFor("bob@mail.lookup-uni.edu"), [WIDE]),
      "an address matches the closest verified domain, or a parent that includes subdomains",
    ],
    [
      same(await schoolsFor("bob@lookup-uni.edu"), [WIDE]),
      "the parent domain itself matches only its own school",
    ],
    [
      same(await schoolsFor("bob@mail.cs.lookup-uni.edu"), [WIDE]),
      "a domain that doesn't include subdomains matches no address under it",
    ],
    [
      same(await schoolsFor("bob@lookup-other.edu"), []) &&
        same(await schoolsFor("bob@xlookup-uni.edu"), []) &&
        same(await schoolsFor("nobody"), []),
      "an unverified domain, a lookalike, or no domain matches no school",
    ],
    [
      (
        await db.query(
          `select has_function_privilege('authenticated', 'public.school_ids_for_email(text)', 'execute') as a,
                  has_function_privilege('anon', 'public.school_ids_for_email(text)', 'execute') as b,
                  has_function_privilege('service_role', 'public.school_ids_for_email(text)', 'execute') as c`,
        )
      ).rows.every((r) => !r.a && !r.b && r.c),
      "only the service role may run it",
    ],
  ];

  console.log("\n=== The schools an address belongs to (#7767) ===");
  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#7767)`);
    }
  }

  await db.exec(
    `delete from schools where id in ('${WIDE}', '${EXACT}', '${PROPOSED}');`,
  );
} catch (e) {
  miss();
  console.log(
    `MISS  the schools an address belongs to (#7767)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
