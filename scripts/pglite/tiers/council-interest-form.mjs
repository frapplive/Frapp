import { db, miss } from "../harness.mjs";

// ─── Functional: the council's form (20261223045600, #8802) ─────────────────
//
// `spec/behavior/ifc-recruitment.md` § The council's form, on the functions
// the API calls:
//
//   - it takes sign-ups only while the council is approved, recruits and has
//     an open season;
//   - it lists accepted chapters at the school with Recruitment on, never an
//     NPHC one, and names the ones left off;
//   - one submission puts the person on the council's list, and each ticked
//     chapter gets the interest, a candidate in New and the submission;
//   - sending it again sets the picks: unticked is withdrawn, ticked again is
//     reopened (#8610), joined is kept;
//   - the withdraw link takes them off the list and out of its chapters;
//   - on a chapter's own form, someone who withdrew is reopened and someone
//     the chapter closed is not (#8610).
console.log("\n=== Functional: the council's form (20261223045600) ===");
try {
  const P = "c8802000-0000-4000-8000-0000000000";
  const SCHOOL = `${P}a1`;
  const [CH_A, CH_B, CH_C, CH_OFF, CH_NPHC, CH_PENDING] = [
    "c1",
    "c2",
    "c3",
    "c4",
    "c5",
    "c6",
  ].map((id) => P + id);
  const CHAPTERS = [CH_A, CH_B, CH_C, CH_OFF, CH_NPHC, CH_PENDING];
  const IFC = `${P}d1`;
  const USER = `${P}e1`;

  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const fn = async (sql, params) => Object.values(await one(sql, params))[0];

  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'Council Form School', 'CFS', 'verified')`,
    [SCHOOL],
  );
  await db.query(
    `insert into school_email_domains (school_id, domain, status, verified_via)
     values ($1, 'cfs-tier.edu', 'verified', 'staff')`,
    [SCHOOL],
  );
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id)
     values ($1, 'council-form-1@example.com', 'Council Officer', gen_random_uuid())`,
    [USER],
  );
  await db.query(
    `insert into chapters (id, name, university, org_archetype, enabled_modules) values
       ($1, 'CF Alpha', 'CFS', 'ifc', '{}'), ($2, 'CF Beta', 'CFS', 'ifc', '{}'),
       ($3, 'CF Gamma', 'CFS', 'ifc', '{}'), ($4, 'CF Off', 'CFS', 'ifc', '{"rush": false}'),
       ($5, 'CF Nphc', 'CFS', 'nphc', '{}'), ($6, 'CF Pending', 'CFS', 'ifc', '{}')`,
    CHAPTERS,
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype)
     values ($1, 'CF IFC', 'CFS', 'council', 'ifc', 'open_bidding', $2, 'council')`,
    [IFC, SCHOOL],
  );
  for (const chapter of CHAPTERS) {
    await db.query(
      `insert into school_chapters (school_id, chapter_id, proposed_by, status)
       values ($1, $2, $3, 'active')`,
      [SCHOOL, chapter, USER],
    );
    await db.query(
      `insert into council_chapters (council_id, chapter_id, status, proposed_by_side) values ($1, $2, $3, 'council')`,
      [IFC, chapter, chapter === CH_PENDING ? "proposed" : "accepted"],
    );
  }
  const form = async (tenant, slug) =>
    (
      await one(
        `insert into chapter_interest_forms (chapter_id, slug, is_open) values ($1, $2, true) returning id`,
        [tenant, slug],
      )
    ).id;
  const FORM = await form(IFC, "councilform1");
  const FORM_A = await form(CH_A, "councilforma1");
  await db.query(
    `insert into chapter_interest_form_labels (form_id, label) values ($1, 'tabling-quad'), ($1, 'dorms')`,
    [FORM],
  );

  let n = 0;
  const start = (formId, email) =>
    fn(
      `select public.start_interest_form_code($1, $2, 'salt', 'code-hash', $3, 600, 3600, 50, 200, 0)`,
      [formId, email, `cf-ip-${(n += 1)}`],
    );
  const verified = async (formId, email) => {
    const { id } = await start(formId, email);
    await fn(
      `select public.confirm_interest_form_code($1, $2, 'code-hash', 'proof', 1800, 5)`,
      [formId, id],
    );
    return id;
  };
  const send = (id, chapters, extra = {}) =>
    fn(
      `select public.submit_council_interest_form($1, $2, 'proof', $3, 'Doe', null, 2030::smallint,
         null, $4, $8, $5, $6, array['agree_18'], $7, 31536000)`,
      [
        FORM,
        id,
        extra.first ?? "Pat",
        chapters,
        extra.label ?? null,
        extra.words ?? "2026-12-22",
        extra.token ?? `cf-tok-${(n += 1)}`,
        extra.left ?? [],
      ],
    );
  const sendOwn = (id) =>
    fn(
      `select public.submit_interest_form($1, $2, 'proof', 'Pat', 'Doe', null, 2030::smallint,
         null, '{}', null, null, '2026-12-22', array['agree_18'], $3, 31536000)`,
      [FORM_A, id, `cf-tok-${(n += 1)}`],
    );
  const state = () =>
    fn(`select public.council_interest_form_state($1)`, [IFC]);
  const picks = async (email) =>
    (
      await one(
        `select coalesce(array_agg(c.name order by c.name), '{}') as names from chapters c
          where c.id = any(public.council_interest_form_picks($1, $2))`,
        [IFC, email],
      )
    ).names;
  const candidates = async () =>
    (
      await db.query(
        `select c.name || ':' || rc.stage || ':' || coalesce(rc.closed_reason, '-') as line
           from rush_candidates rc join chapters c on c.id = rc.chapter_id
          where rc.chapter_id = any($1) order by 1`,
        [CHAPTERS],
      )
    ).rows.map((r) => r.line);
  const list = () =>
    fn(`select public.council_master_list($1, null, $2)`, [IFC, USER]);

  // ── When it takes sign-ups ──
  const unapproved = [
    (await state()).takes_signups,
    (await start(FORM, "a@cfs-tier.edu")).reason,
  ];
  await db.query(
    `update chapters set council_verified_at = now() where id = $1`,
    [IFC],
  );
  await db.query(
    `insert into council_recruitment_seasons (council_id, term, opens_at, closes_at, status)
     values ($1, 'Spring 2027', now() + interval '2 days', now() + interval '30 days', 'planned')`,
    [IFC],
  );
  const planned = await state();
  const plannedStart = (await start(FORM, "a@cfs-tier.edu")).reason;
  await db.query(
    `update council_recruitment_seasons set status = 'open', opens_at = now() - interval '1 day' where council_id = $1`,
    [IFC],
  );
  const open = await state();
  const offDomain = (await start(FORM, "a@gmail.com")).reason;

  // ── The first time ──
  const id1 = await verified(FORM, "Pat@cfs-tier.edu");
  const picksBefore = await picks("pat@cfs-tier.edu");
  const notListed = await send(id1, [CH_A, CH_OFF]);
  const oldWords = await send(id1, [CH_A], { words: "2026-11-24" });
  const first = await send(id1, [CH_B, CH_A, CH_A], { label: "Tabling-Quad" });
  const again1 = await send(id1, [CH_A]);
  const picksAfter = await picks("pat@cfs-tier.edu");
  const candidatesFirst = await candidates();
  const listFirst = await list();
  const rows = await one(
    `select count(*) filter (where chapter_id = $2 and candidate_id is null
                               and withdraw_token_hash is not null)::int as council,
            count(*) filter (where chapter_id <> $2 and candidate_id is not null
                               and withdraw_token_hash is null)::int as chapters
       from interest_form_submissions where form_id = $1`,
    [FORM, IFC],
  );

  // ── Again: B unticked, C ticked, then B back, and A joined ──
  const second = await send(
    await verified(FORM, "pat@cfs-tier.edu"),
    [CH_A, CH_C],
    { label: "dorms", left: [CH_B] },
  );
  const candidatesSecond = await candidates();
  const labelKept = (await list()).people[0].form_label;
  await db.query(
    `update rush_candidates set bid_state = 'accepted' where chapter_id = $1`,
    [CH_A],
  );
  const third = await send(
    await verified(FORM, "pat@cfs-tier.edu"),
    [CH_B, CH_C],
    { token: "cf-tok-council", left: [CH_A] },
  );
  const candidatesThird = await candidates();

  // ── Nobody ticked ──
  const none = await send(await verified(FORM, "sam@cfs-tier.edu"), [], {
    first: "Sam",
  });
  const listNone = (await list()).people.map((p) => [
    p.first_name,
    p.picks.length,
  ]);

  // ── The withdraw link ──
  const preview = await fn(
    `select public.preview_interest_form_withdrawal('cf-tok-council')`,
    [],
  );
  const withdrawn = await fn(
    `select public.withdraw_interest_form('cf-tok-council', 'chapter')`,
    [],
  );
  const candidatesWithdrawn = await candidates();
  const listWithdrawn = (await list()).people.map((p) => p.first_name);

  // ── #8610 on a chapter's own form ──
  await db.query(
    `update rush_candidates set stage = 'closed', closed_reason = 'withdrew', bid_state = 'none' where chapter_id = $1`,
    [CH_A],
  );
  const back = await sendOwn(await verified(FORM_A, "pat@cfs-tier.edu"));
  const reopened = (await candidates()).find((l) => l.startsWith("CF Alpha"));
  await db.query(
    `update rush_candidates set stage = 'closed', closed_reason = 'chapter_passed' where chapter_id = $1`,
    [CH_A],
  );
  const passed = await sendOwn(await verified(FORM_A, "pat@cfs-tier.edu"));
  const stillClosed = (await candidates()).find((l) =>
    l.startsWith("CF Alpha"),
  );

  // ── A chapter that passed keeps its answer, and what it was told ──
  await db.query(
    `update interest_form_submissions set phone = '5185550100', answers = '{"q":"a"}', referrer_text = 'A friend'
      where chapter_id = $1 and email = 'pat@cfs-tier.edu'`,
    [CH_A],
  );
  await send(await verified(FORM, "pat@cfs-tier.edu"), [CH_A]);
  const carried = await one(
    `select form_id, phone, answers, referrer_text from interest_form_submissions
      where chapter_id = $1 and email = 'pat@cfs-tier.edu' order by created_at desc limit 1`,
    [CH_A],
  );
  await send(await verified(FORM, "pat@cfs-tier.edu"), [], { left: [CH_A] });
  const unticked = (await candidates()).find((l) => l.startsWith("CF Alpha"));
  await send(await verified(FORM, "pat@cfs-tier.edu"), [CH_A]);
  const reticked = (await candidates()).find((l) => l.startsWith("CF Alpha"));
  // CF Gamma isn't ticked and the page never said they unticked it.
  await send(await verified(FORM, "pat@cfs-tier.edu"), [CH_A, CH_C]);
  await send(await verified(FORM, "pat@cfs-tier.edu"), [CH_A]);
  const unsaid = (await candidates()).find((l) => l.startsWith("CF Gamma"));

  // ── Two addresses, merged into one person ──
  const pnmOf = async (email) =>
    (await one(`select id from pnms where school_email = $1`, [email])).id;
  await send(await verified(FORM, "mo@cfs-tier.edu"), [CH_B], { first: "Mo" });
  await send(await verified(FORM, "mo2@cfs-tier.edu"), [CH_B, CH_C], {
    first: "Mo",
  });
  const merge = await fn(`select public.merge_pnms($1, $2, $3, $4)`, [
    IFC,
    await pnmOf("mo@cfs-tier.edu"),
    await pnmOf("mo2@cfs-tier.edu"),
    USER,
  ]);
  const mergedPicks = await picks("mo2@cfs-tier.edu");
  await send(await verified(FORM, "mo2@cfs-tier.edu"), [CH_C], {
    first: "Mo",
    left: [CH_B],
    token: "cf-tok-mo2",
  });
  const mergedLeft = await one(
    `select count(*) filter (where closed_reason is null)::int as open, count(*)::int as all
       from rush_candidates where chapter_id = $1
        and pnm_id in (select id from pnms where school_email like 'mo%@cfs-tier.edu')`,
    [CH_B],
  );
  const mergedAfter = await picks("mo@cfs-tier.edu");
  const mergedAnswers = `select count(*)::int from interest_form_submissions where email like 'mo%@cfs-tier.edu'`;
  const answersHeld = (await fn(mergedAnswers)) > 1;
  const mergedGone = await fn(
    `select public.withdraw_interest_form('cf-tok-mo2', 'chapter')`,
  );
  const answersLeft = await fn(mergedAnswers);

  // ── The season ends ──
  const late = await verified(FORM, "late@cfs-tier.edu");
  await db.query(
    `update council_recruitment_seasons set closes_at = now() - interval '1 minute' where council_id = $1`,
    [IFC],
  );
  const lateSend = await send(late, [CH_B]);

  // ── A school no address can be checked against (#8875) ──
  const checkedDomain = (await start(FORM_A, "nodomain@gmail.com")).reason;
  await db.query(
    `update school_email_domains set status = 'proposed' where school_id = $1`,
    [SCHOOL],
  );
  const anyEmail = await sendOwn(await verified(FORM_A, "nodomain@gmail.com"));
  const anyEmailRow = await one(
    `select count(*)::int as candidates, count(pnm_id)::int as people
       from rush_candidates where id = $1`,
    [anyEmail.candidate_id],
  );
  const councilSchoolKept = await fn(
    `select count(*)::int from public.interest_form_schools($1)`,
    [IFC],
  );
  await db.query(
    `update school_email_domains set status = 'verified' where school_id = $1`,
    [SCHOOL],
  );

  const callable = (
    await db.query(
      `select f from unnest(array[
         'public.council_form_season(uuid)',
         'public.council_interest_form_chapters(uuid)',
         'public.council_interest_form_state(uuid)',
         'public.council_interest_form_picks(uuid, text)',
         'public.interest_form_candidate(uuid, uuid, text, text)',
         'public.interest_form_leave_chapter(uuid, text, uuid, boolean)',
         'public.submit_council_interest_form(uuid, uuid, text, text, text, text, smallint, text, uuid[], uuid[], text, text, text[], text, integer)',
         'public.submit_interest_form(uuid, uuid, text, text, text, text, smallint, text, jsonb, text, text, text, text[], text, integer)',
         'public.withdraw_interest_form(text, text)'
       ]) f, unnest(array['anon', 'authenticated']) r
       where has_function_privilege(r, f, 'execute')`,
    )
  ).rows.map((r) => r.f);

  const flags = (result) =>
    result.picks.map((p) => [
      CHAPTERS.indexOf(p.chapter_id),
      p.new,
      p.first,
      p.display_name,
    ]);
  const checks = [
    {
      name: "a council that isn't approved, or whose season hasn't opened, takes no sign-ups",
      got: [
        unapproved,
        planned.takes_signups,
        planned.opens_at !== null,
        plannedStart,
      ],
      want: [[false, "form_closed"], false, true, "form_closed"],
    },
    {
      name: "the form lists accepted chapters with Recruitment on, and names the one left off",
      got: [
        open.takes_signups,
        open.opens_at,
        open.chapters.map((c) => c.name),
        open.left_off,
        open.school.domains,
        offDomain,
      ],
      want: [
        true,
        null,
        ["CF Alpha", "CF Beta", "CF Gamma"],
        ["CF Off"],
        ["cfs-tier.edu"],
        "wrong_domain",
      ],
    },
    {
      name: "a chapter not listed, or older words, is refused and the proof stays good",
      got: [picksBefore, notListed.reason, oldWords.reason, first.ok],
      want: [[], "chapters_changed", "consent_outdated", true],
    },
    {
      name: "each ticked chapter gets a candidate in New, once, and the proof is spent",
      got: [flags(first), again1.reason, candidatesFirst, picksAfter, rows],
      want: [
        [
          [0, true, true, "Pat Doe"],
          [1, true, true, "Pat Doe"],
        ],
        "bad_proof",
        ["CF Alpha:new:-", "CF Beta:new:-"],
        ["CF Alpha", "CF Beta"],
        { council: 1, chapters: 2 },
      ],
    },
    {
      name: "the council's list shows its form, the code and both picks",
      got: [
        listFirst.people.map((p) => [
          p.first_name,
          p.form_at !== null,
          p.form_label,
          p.picks.map((x) => [x.form_at, x.label]),
        ]),
      ],
      want: [
        [
          [
            "Pat",
            true,
            "tabling-quad",
            [
              [null, null],
              [null, null],
            ],
          ],
        ],
      ],
    },
    {
      name: "unticking withdraws, and the first code stays",
      got: [flags(second), candidatesSecond, labelKept],
      want: [
        [
          [0, false, false, "Pat Doe"],
          [2, true, true, "Pat Doe"],
        ],
        ["CF Alpha:new:-", "CF Beta:closed:withdrew", "CF Gamma:new:-"],
        "tabling-quad",
      ],
    },
    {
      name: "ticking again reopens, and a chapter they joined is kept",
      got: [flags(third), candidatesThird],
      want: [
        [
          [1, true, true, "Pat Doe"],
          [2, false, false, "Pat Doe"],
        ],
        ["CF Alpha:new:-", "CF Beta:new:-", "CF Gamma:new:-"],
      ],
    },
    {
      name: "ticking no chapter still puts them on the list",
      got: [
        none.ok,
        none.picks,
        listNone.sort((a, b) => a[0].localeCompare(b[0])),
      ],
      want: [
        true,
        [],
        [
          ["Pat", 3],
          ["Sam", 0],
        ],
      ],
    },
    {
      name: "the withdraw link takes them off the list and out of its chapters, but not one they joined",
      got: [
        [preview.kind, preview.chapter_name],
        withdrawn,
        candidatesWithdrawn,
        listWithdrawn,
      ],
      want: [
        ["council", "CF IFC"],
        { ok: true, candidates: 2 },
        [
          "CF Alpha:new:-",
          "CF Beta:closed:withdrew",
          "CF Gamma:closed:withdrew",
        ],
        ["Sam"],
      ],
    },
    {
      name: "a chapter's own form reopens someone who withdrew, not someone it closed (#8610)",
      got: [
        back.candidate_reopened,
        reopened,
        passed.candidate_reopened,
        stillClosed,
      ],
      want: [true, "CF Alpha:new:-", false, "CF Alpha:closed:chapter_passed"],
    },
    {
      name: "the council's form keeps what they told a chapter on its own",
      got: [
        carried.form_id === FORM,
        carried.phone,
        carried.answers,
        carried.referrer_text,
      ],
      want: [true, "5185550100", { q: "a" }, "A friend"],
    },
    {
      name: "unticking and ticking again doesn't undo a chapter's pass",
      got: [unticked, reticked],
      want: [
        "CF Alpha:closed:chapter_passed",
        "CF Alpha:closed:chapter_passed",
      ],
    },
    {
      name: "a chapter left out but not unticked is kept",
      got: unsaid,
      want: "CF Gamma:new:-",
    },
    {
      name: "a merged address shows and withdraws the whole person's picks",
      got: [
        merge.ok,
        mergedPicks,
        mergedLeft.open,
        mergedLeft.all > 0,
        mergedAfter,
      ],
      want: [true, ["CF Beta", "CF Gamma"], 0, true, ["CF Gamma"]],
    },
    {
      name: "withdrawing from a council deletes what both of a merged person's addresses sent it",
      got: [answersHeld, mergedGone.ok, answersLeft],
      want: [true, true, 0],
    },
    {
      name: "a season past its end takes no more",
      got: lateSend.reason,
      want: "form_closed",
    },
    {
      name: "a chapter whose school has no verified domain takes any email, for its own list only",
      got: [checkedDomain, anyEmail.ok, anyEmailRow, councilSchoolKept],
      want: ["wrong_domain", true, { candidates: 1, people: 0 }, 1],
    },
    {
      name: "no function is callable by anon or authenticated",
      got: callable,
      want: [],
    },
  ];
  for (const { name, got, want } of checks) {
    const canonical = (v) =>
      JSON.stringify(v, (_, x) =>
        x && typeof x === "object" && !Array.isArray(x)
          ? Object.fromEntries(
              Object.entries(x).sort(([a], [b]) => a.localeCompare(b)),
            )
          : x,
      );
    const ok = canonical(got) === canonical(want);
    if (!ok) miss();
    console.log(
      `${ok ? "OK   " : "MISS "} ${name}${ok ? "" : `\n        ↳ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`,
    );
  }

  await db.query(
    `delete from interest_form_submissions where form_id = any($1)`,
    [[FORM, FORM_A]],
  );
  await db.query(`delete from rush_candidates where chapter_id = any($1)`, [
    CHAPTERS,
  ]);
  await db.query(`delete from pnms where school_id = $1`, [SCHOOL]);
  await db.query(`delete from chapters where id = any($1)`, [
    [...CHAPTERS, IFC],
  ]);
  await db.query(`delete from users where id = $1`, [USER]);
  await db.query(`delete from school_email_domains where school_id = $1`, [
    SCHOOL,
  ]);
  await db.query(`delete from schools where id = $1`, [SCHOOL]);
} catch (e) {
  miss();
  console.log(
    `ERR   council form tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
