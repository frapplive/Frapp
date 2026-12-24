import { db, miss } from "../harness.mjs";

// ─── Functional: join requests (20261224123530, #8757) ──────────────────────
//
// What the database holds about asking to join a council:
//
//   - `ask_to_join` is true once: not again within a week, whatever the
//     council answered, and never for someone already in it;
//   - `school_councils` lists the school's councils, never a chapter or
//     another school's, with who started each and where the caller stands, and
//     says "asked" alike for an ask that is open and one that was put away;
//   - `open_join_requests` lists open asks from people still at the school
//     and not yet in, with the address they proved there.
//   - an account that is deleted takes its asks with it.
//
// The rows are deleted at the end.
console.log("\n=== Functional: join requests (20261224123530) ===");
try {
  const id = (n) => `c8757000-0000-4000-8000-0000000000${n}`;
  const SCHOOL = id("a1");
  const OTHER_SCHOOL = id("a2");
  const CHAPTER = id("c1");
  const IFC = id("c2");
  const ELSEWHERE = id("c3");
  const STOPPED = id("c4");
  const STARTER = id("e1");
  const ASKER = id("e2");
  const LEFT = id("e3");
  const one = async (sql, params = []) =>
    Object.values((await db.query(sql, params)).rows[0] ?? {})[0] ?? null;
  const ask = (user) => one("select public.ask_to_join($1, $2)", [IFC, user]);
  const councils = (user) =>
    one("select public.school_councils($1, $2)", [SCHOOL, user]);
  const standing = async (user) => (await councils(user))[0]?.standing;
  const openAsks = async () =>
    (await one("select public.open_join_requests($1)", [IFC])).map((r) => [
      r.name,
      r.school_email,
      r.account_email,
    ]);

  await db.exec(`
    insert into schools (id, name, short_name) values
      ('${SCHOOL}', 'Join Tier School', 'JTS'),
      ('${OTHER_SCHOOL}', 'Other Join Tier School', 'OJT');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${STARTER}', '${id("f1")}', 'starter@example.com', 'Tier Starter'),
      ('${ASKER}', '${id("f2")}', 'asker-home@example.com', 'Tier Asker'),
      ('${LEFT}', '${id("f3")}', 'left-home@example.com', 'Tier Left');
    insert into school_members (school_id, user_id, status, verified_via, verified_email, verified_at) values
      ('${SCHOOL}', '${STARTER}', 'member', 'email_code', 'starter@jts.edu', now()),
      ('${SCHOOL}', '${ASKER}', 'member', 'email_code', 'asker@jts.edu', now()),
      ('${SCHOOL}', '${LEFT}', 'member', 'email_code', 'left@jts.edu', now());
    insert into chapters (id, name, university) values
      ('${CHAPTER}', 'Join Tier Chapter', 'Join Tier School');
    insert into chapters (id, name, university, kind, council_type, recruitment_model,
                          council_school_id, org_archetype, legal_accepted_by) values
      ('${IFC}', 'Join Tier IFC', 'JTS', 'council', 'ifc', 'open_bidding', '${SCHOOL}', 'council', '${STARTER}'),
      ('${ELSEWHERE}', 'Elsewhere IFC', 'OJT', 'council', 'ifc', 'open_bidding', '${OTHER_SCHOOL}', 'council', '${STARTER}'),
      ('${STOPPED}', 'Join Tier Panhellenic', 'JTS', 'council', 'panhellenic', 'formal', '${SCHOOL}', 'council', '${STARTER}');
    insert into members (chapter_id, user_id) values ('${IFC}', '${STARTER}');
  `);

  const listed = (await councils(ASKER)).map((c) => [
    c.name,
    c.council_type,
    c.started_by_name,
    c.standing,
  ]);
  await db.exec(
    `update council_reviews set started_title = 'President' where council_id = '${STOPPED}'`,
  );
  const listedOnceWhole = (await councils(ASKER)).map((c) => c.name);
  await db.exec(
    `update council_reviews set started_title = null where council_id = '${STOPPED}'`,
  );
  const starterStanding = await standing(STARTER);
  const memberAsk = await ask(STARTER);
  const first = await ask(ASKER);
  const second = await ask(ASKER);
  const asked = await standing(ASKER);
  await ask(LEFT);
  await db.exec(
    `update school_members set left_at = now() where user_id = '${LEFT}'`,
  );
  const open = await openAsks();

  await db.exec(
    `update join_requests set status = 'dismissed', decided_by = '${STARTER}', decided_at = now() where user_id = '${ASKER}'`,
  );
  const dismissedStanding = await standing(ASKER);
  const askedAfterDismiss = await ask(ASKER);
  const openAfterDismiss = await openAsks();

  await db.exec(
    `update join_requests set asked_at = now() - interval '8 days' where user_id = '${ASKER}'`,
  );
  const weekLater = await standing(ASKER);
  const askedAgain = await ask(ASKER);
  const reopened = (
    await db.query(
      `select status, decided_by, decided_at from join_requests where user_id = '${ASKER}'`,
    )
  ).rows[0];

  await db.exec(
    `insert into members (chapter_id, user_id) values ('${IFC}', '${ASKER}')`,
  );
  const openOnceIn = await openAsks();
  await db.exec(
    `delete from members where chapter_id = '${IFC}' and user_id = '${ASKER}'`,
  );
  const openOnceOut = await openAsks();
  await ask(ASKER);

  const asksOf = async (user) =>
    Number(
      await one("select count(*) from join_requests where user_id = $1", [
        user,
      ]),
    );
  const beforeDeletion = await asksOf(LEFT);
  await one("select public.anonymize_user($1)", [LEFT]);
  const afterDeletion = [await asksOf(LEFT), await asksOf(ASKER)];

  const checks = [
    {
      name: "a school lists its own councils, who started each, and no chapter",
      got: listed,
      want: [["Join Tier IFC", "ifc", "Tier Starter", "none"]],
    },
    {
      name: "a council that stopped while it was being made isn't listed until it is whole",
      got: listedOnceWhole,
      want: ["Join Tier IFC", "Join Tier Panhellenic"],
    },
    {
      name: "someone in the council is a member there, and can't ask",
      got: [starterStanding, memberAsk],
      want: ["member", false],
    },
    {
      name: "an ask is new once",
      got: [first, second, asked],
      want: [true, false, "asked"],
    },
    {
      name: "the council sees who asked, not someone who left the school",
      got: open,
      want: [["Tier Asker", "asker@jts.edu", "asker-home@example.com"]],
    },
    {
      name: "a dismissed ask still reads as asked, and asking again changes nothing",
      got: [dismissedStanding, askedAfterDismiss, openAfterDismiss],
      want: ["asked", false, []],
    },
    {
      name: "a week later they can ask again, afresh",
      got: [weekLater, askedAgain, reopened],
      want: [
        "none",
        true,
        { status: "open", decided_by: null, decided_at: null },
      ],
    },
    {
      name: "getting in answers the ask, and leaving doesn't bring it back",
      got: [openOnceIn, openOnceOut],
      want: [[], []],
    },
    {
      name: "a deleted account takes its own asks with it, and no one else's",
      got: [beforeDeletion, ...afterDeletion],
      want: [1, 0, 1],
    },
  ];
  for (const { name, got, want } of checks) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) miss();
    console.log(
      `${ok ? "OK   " : "MISS "} ${name}${ok ? "" : `\n        ↳ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`,
    );
  }

  await db.exec(`
    delete from members where chapter_id = '${IFC}';
    delete from chapters where id in ('${CHAPTER}', '${IFC}', '${ELSEWHERE}', '${STOPPED}');
    delete from school_members where school_id in ('${SCHOOL}', '${OTHER_SCHOOL}');
    delete from users where id in ('${STARTER}', '${ASKER}', '${LEFT}');
    delete from schools where id in ('${SCHOOL}', '${OTHER_SCHOOL}');
  `);
} catch (e) {
  miss();
  console.log(
    `ERR   join requests tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
