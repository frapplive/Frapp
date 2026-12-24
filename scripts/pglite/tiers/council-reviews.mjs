import { db, miss } from "../harness.mjs";

// ─── Functional: council reviews (20261222210842, #8756) ────────────────────
//
// What the database holds about the Frapp team's check of a council:
//
//   - every council opens its own review, `waiting` with an email owed (or
//     `approved` when it was created verified), and a chapter opens none;
//   - `claim_council_review_mail` hands an owed email out once a try, five
//     minutes after a start at the earliest unless the council is named, and
//     stops trying the founder, never the team, after six;
//   - `open_council_review_link` and `decide_council_review` refuse a dead
//     link and someone in the council, and deciding refuses a second answer; approving sets the council's own columns with who
//     did it, and asking doesn't;
//   - `council_review_facts` names the school address, never the account's.
//
// The rows are deleted at the end.
console.log("\n=== Functional: council reviews (20261222210842) ===");
try {
  const id = (n) => `c8756000-0000-4000-8000-0000000000${n}`;
  const SCHOOL = id("a1");
  const CHAPTER = id("c1");
  const IFC = id("c2");
  const NPC = id("c3");
  const FOUNDER = id("e1");
  const STAFF = id("e2");
  const OFFICER = id("e3");
  const one = async (sql, params = []) =>
    Object.values((await db.query(sql, params)).rows[0] ?? {})[0] ?? null;
  const claim = (council = null) =>
    one("select public.claim_council_review_mail(10, $1)", [council]);
  const decide = (hash, actor, decision) =>
    one("select public.decide_council_review($1, $2, $3)", [
      hash,
      actor,
      decision,
    ]);
  const open = (hash, actor) =>
    one("select public.open_council_review_link($1, $2)", [hash, actor]);
  const review = async (council) =>
    (
      await db.query(
        `select status, started_by, decided_by, mail_attempts,
                mail_due_at is not null as owed
           from council_reviews where council_id = $1`,
        [council],
      )
    ).rows[0] ?? null;

  await db.exec(`
    insert into schools (id, name, short_name) values
      ('${SCHOOL}', 'Review Tier School', 'RTS');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${FOUNDER}', '${id("f1")}', 'founder-home@example.com', 'Tier Founder'),
      ('${STAFF}', '${id("f2")}', 'staff@example.com', 'Tier Staff'),
      ('${OFFICER}', '${id("f3")}', 'officer@example.com', 'Tier Officer');
    insert into school_members (school_id, user_id, status, verified_via, verified_email, verified_at)
      values ('${SCHOOL}', '${FOUNDER}', 'member', 'email_code', 'founder@rts.edu', now());
    insert into chapters (id, name, university) values
      ('${CHAPTER}', 'Review Tier Chapter', 'Review Tier School');
    insert into chapters (id, name, university, kind, council_type, recruitment_model,
                          council_school_id, org_archetype, legal_accepted_by) values
      ('${IFC}', 'Tier IFC', 'RTS', 'council', 'ifc', 'open_bidding', '${SCHOOL}', 'council', '${FOUNDER}');
    insert into chapters (id, name, university, kind, council_type, recruitment_model,
                          council_school_id, org_archetype, council_verified_at) values
      ('${NPC}', 'Tier Panhellenic', 'RTS', 'council', 'panhellenic', 'none', '${SCHOOL}', 'council', now());
    insert into members (chapter_id, user_id) values ('${IFC}', '${OFFICER}');
    insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
      values ('${IFC}', '${CHAPTER}', 'proposed', 'council');
  `);

  const opened = await review(IFC);
  const openedVerified = await review(NPC);
  const openedChapter = await review(CHAPTER);

  const ours = (list) => list.filter((m) => m.council_id === IFC).length;
  const sweptEarly = ours(await claim());
  const [first] = await claim(IFC);
  const claimedTwice = ours(await claim(IFC));
  const sweptAgain = ours(await claim());
  await db.exec(
    `update council_reviews set mail_attempts = 9, mail_due_at = now() where council_id = '${IFC}'`,
  );
  const teamNeverStops = ours(await claim());

  await db.exec(
    `update council_reviews set link_hash = 'old', link_expires_at = now() - interval '1 minute' where council_id = '${IFC}'`,
  );
  const expired = await decide("old", STAFF, "approve");
  const openedExpired = await open("old", STAFF);
  await db.exec(
    `update council_reviews set link_hash = 'live', link_expires_at = now() + interval '1 day' where council_id = '${IFC}'`,
  );
  const wrongLink = await decide("nope", STAFF, "approve");
  const byFounder = await decide("live", FOUNDER, "approve");
  const byOfficer = await decide("live", OFFICER, "approve");
  const openedByFounder = await open("live", FOUNDER);
  const openedByOfficer = await open("live", OFFICER);
  const openedByStaff = await open("live", STAFF);
  const asked = await decide("live", STAFF, "ask");
  const askedTwice = await decide("live", STAFF, "ask");
  const verifiedAfterAsk = await one(
    "select council_verified_at is not null from chapters where id = $1",
    [IFC],
  );
  await db.exec(
    `update council_reviews set mail_attempts = 6, mail_due_at = now() where council_id = '${IFC}'`,
  );
  const founderStops = ours(await claim());
  // The founder's school email gone, there is no address to give the school.
  await db.query(
    "update school_members set left_at = now() where school_id = $1",
    [SCHOOL],
  );
  const noEmail = await decide("live", STAFF, "approve");
  const afterNoEmail = await review(IFC);
  await db.query(
    "update school_members set left_at = null where school_id = $1",
    [SCHOOL],
  );
  const approved = await decide("live", STAFF, "approve");
  const approvedTwice = await decide("live", STAFF, "approve");
  const after = await review(IFC);
  const councilRow = (
    await db.query(
      `select council_verified_at is not null as verified, council_verified_by as by
         from chapters where id = $1`,
      [IFC],
    )
  ).rows[0];

  const schoolRow = (
    await db.query(
      `select s.status,
              (select jsonb_agg(jsonb_build_array(d.domain, d.verified_via, d.verified_by))
                 from school_email_domains d where d.school_id = s.id) as domains
         from schools s where s.id = $1`,
      [SCHOOL],
    )
  ).rows[0];
  const addsAfter = (await one("select public.council_review_facts($1)", [IFC]))
    ?.adds_domain;

  const checks = [
    {
      name: "a council opens its own review, waiting, with the team's email owed",
      got: opened,
      want: {
        status: "waiting",
        started_by: FOUNDER,
        decided_by: null,
        mail_attempts: 0,
        owed: true,
      },
    },
    {
      name: "a council created verified is approved and owes nothing",
      got: [openedVerified.status, openedVerified.owed],
      want: ["approved", false],
    },
    { name: "a chapter opens no review", got: openedChapter, want: null },
    {
      name: "the sweep leaves a new council to the API's own send",
      got: sweptEarly,
      want: 0,
    },
    {
      name: "naming the council claims it, with the school address and its invites",
      got: [
        first?.attempts,
        first?.started_by_name,
        first?.started_by_email,
        first?.invites_waiting,
        first?.other_councils,
      ],
      want: [
        1,
        "Tier Founder",
        "founder@rts.edu",
        1,
        [{ name: "Tier Panhellenic", approved: true }],
      ],
    },
    {
      name: "a claimed email isn't due again yet, to the sweep or by name",
      got: [sweptAgain, claimedTwice],
      want: [0, 0],
    },
    {
      name: "a live link opens for staff, not for the council or once expired",
      got: [
        openedByStaff.review?.council_name,
        openedByFounder.reason,
        openedByOfficer.reason,
        openedExpired.reason,
      ],
      want: ["Tier IFC", "own_council", "own_council", "not_found"],
    },
    {
      name: "a school with no domain shows the one approving adds, and approving adds it (#8915)",
      got: [first?.adds_domain, schoolRow, addsAfter],
      want: [
        "rts.edu",
        { status: "verified", domains: [["rts.edu", "staff", STAFF]] },
        null,
      ],
    },
    {
      name: "a council whose school would be left with no address isn't approved",
      got: [noEmail.reason, afterNoEmail.status],
      want: ["no_school_email", "asked"],
    },
    { name: "the team is tried past six", got: teamNeverStops, want: 1 },
    { name: "the founder isn't", got: founderStops, want: 0 },
    {
      name: "a dead or unknown link answers not_found",
      got: [expired.reason, wrongLink.reason],
      want: ["not_found", "not_found"],
    },
    {
      name: "nobody in the council can answer for it",
      got: [byFounder.reason, byOfficer.reason],
      want: ["own_council", "own_council"],
    },
    {
      name: "asking answers once and approves nothing",
      got: [asked.ok, askedTwice.reason, verifiedAfterAsk],
      want: [true, "already_asked", false],
    },
    {
      name: "approving after asking works, once",
      got: [approved.ok, approved.council_id, approvedTwice.reason],
      want: [true, IFC, "already_approved"],
    },
    {
      name: "approving records who, on the review and the council, and owes the founder's email",
      got: [after, councilRow],
      want: [
        {
          status: "approved",
          started_by: FOUNDER,
          decided_by: STAFF,
          mail_attempts: 0,
          owed: true,
        },
        { verified: true, by: STAFF },
      ],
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
    delete from council_chapters where council_id = '${IFC}';
    delete from members where chapter_id = '${IFC}';
    delete from chapters where id in ('${CHAPTER}', '${IFC}', '${NPC}');
    delete from school_members where school_id = '${SCHOOL}';
    delete from users where id in ('${FOUNDER}', '${STAFF}', '${OFFICER}');
    delete from schools where id = '${SCHOOL}';
  `);
} catch (e) {
  miss();
  console.log(
    `ERR   council reviews tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
