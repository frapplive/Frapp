import { db, miss } from "../harness.mjs";

// ─── Functional: inviting a chapter that isn't on Frapp (#9071) ─────────────
//
// `spec/architecture/school-layer.md` § 2.4 "Inviting a chapter that isn't on
// Frapp", on the functions the API calls (20261224180051):
//
//   - an invited chapter is on the council's form and its list, under the
//     invite's id, never an NPHC one;
//   - who ticks it is held: unticking, the withdraw link and deleting the
//     person each drop the hold, and a merge moves it;
//   - only the invited address's own chapter turns the invite into a link;
//   - joining gives the chapter everyone held, once, with what they sent the
//     council; a no drops them and the invite, and a chapter's own request
//     ending doesn't;
//   - somebody who left the chapter itself isn't given back to it;
//   - the email is claimed only for an approved council and a chapter nobody
//     ever got into.
console.log(
  "\n=== Functional: inviting a chapter that isn't on Frapp (20261224180051) ===",
);
try {
  const P = "c9071000-0000-4000-8000-0000000000";
  const SCHOOL = `${P}a1`;
  const [DIR_NEW, DIR_OTHER, DIR_NPHC, DIR_NO, DIR_BACK] = [
    "b1",
    "b2",
    "b3",
    "b4",
    "b5",
  ].map((id) => P + id);
  const [CH_ON, CH_NEW, CH_OTHER, CH_NO, CH_BACK] = [
    "c1",
    "c2",
    "c3",
    "c4",
    "c5",
  ].map((id) => P + id);
  const IFC = `${P}d1`;
  const USER = `${P}e1`;
  const INVITED = `${P}e2`;

  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const all = async (sql, params = []) => (await db.query(sql, params)).rows;
  const fn = async (sql, params) => Object.values(await one(sql, params))[0];

  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'Invite School', 'INV', 'verified')`,
    [SCHOOL],
  );
  await db.query(
    `insert into school_email_domains (school_id, domain, status, verified_via)
     values ($1, 'inv-tier.edu', 'verified', 'staff')`,
    [SCHOOL],
  );
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id)
     values ($1, 'council-invite-1@example.com', 'Council Officer', gen_random_uuid())`,
    [USER],
  );
  await db.query(
    `insert into chapter_directory (id, org_letters, org_name, archetype, university, university_short, source) values
       ($1, 'ΑΒ', 'Inv New', 'ifc', 'Invite School', 'INV', 'seed'),
       ($2, 'ΑΓ', 'Inv Other', 'ifc', 'Invite School', 'INV', 'seed'),
       ($3, 'ΑΔ', 'Inv Nphc', 'nphc', 'Invite School', 'INV', 'seed'),
       ($4, 'ΑΕ', 'Inv No', 'ifc', 'Invite School', 'INV', 'seed'),
       ($5, 'ΑΖ', 'Inv Back', 'ifc', 'Invite School', 'INV', 'seed')`,
    [DIR_NEW, DIR_OTHER, DIR_NPHC, DIR_NO, DIR_BACK],
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype)
     values ($1, 'Inv IFC', 'INV', 'council', 'ifc', 'open_bidding', $2, 'council')`,
    [IFC, SCHOOL],
  );
  const setUp = async (id, name, directory) => {
    await db.query(
      `insert into chapters (id, name, university, org_archetype, enabled_modules, directory_id)
       values ($1, $2, 'INV', 'ifc', '{}', $3)`,
      [id, name, directory],
    );
    await db.query(
      `insert into school_chapters (school_id, chapter_id, proposed_by, status)
       values ($1, $2, $3, 'active')`,
      [SCHOOL, id, USER],
    );
  };
  await setUp(CH_ON, "Inv On", null);
  await db.query(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
     values ($1, $2, 'accepted', 'council')`,
    [IFC, CH_ON],
  );
  const invite = async (directory, email) =>
    (
      await one(
        `insert into council_chapter_invites (council_id, directory_id, email, invited_by, notice_due_at)
         values ($1, $2, $3, $4, now()) returning id`,
        [IFC, directory, email, USER],
      )
    ).id;
  const NEW = await invite(DIR_NEW, "new@example.com");
  const OTHER = await invite(DIR_OTHER, "other@example.com");
  await invite(DIR_NPHC, "nphc@example.com");
  const NO = await invite(DIR_NO, "no@example.com");
  const { id: FORM } = await one(
    `insert into chapter_interest_forms (chapter_id, slug, is_open) values ($1, 'invitetier1', true) returning id`,
    [IFC],
  );
  await db.query(
    `insert into council_recruitment_seasons (council_id, term, opens_at, closes_at, status)
     values ($1, 'Spring 2027', now() - interval '1 day', now() + interval '30 days', 'open')`,
    [IFC],
  );

  // ── The emails ──
  const claim = async (id = null) =>
    (
      await all(
        `select email, sent_at is not null as sent, notice_attempts
           from public.claim_council_chapter_invites(20, $1) order by email`,
        [id],
      )
    ).map((r) => [r.email, r.sent, r.notice_attempts]);
  const heldBack = await claim();
  await db.query(
    `update chapters set council_verified_at = now() where id = $1`,
    [IFC],
  );
  const claimedOne = await claim(NEW);
  const claimedRest = await claim();
  const claimedTwice = await claim();

  // ── The form ──
  let n = 0;
  const send = async (email, chapters, extra = {}) => {
    const { id } = await fn(
      `select public.start_interest_form_code($1, $2, 'salt', 'code-hash', $3, 600, 3600, 50, 200, 0)`,
      [FORM, email, `inv-ip-${(n += 1)}`],
    );
    await fn(
      `select public.confirm_interest_form_code($1, $2, 'code-hash', 'proof', 1800, 5)`,
      [FORM, id],
    );
    return fn(
      `select public.submit_council_interest_form($1, $2, 'proof', $3, 'Doe', null, 2030::smallint,
         '5185550100', $4, $5, null, '2026-12-22', array['agree_18'], $6, 31536000)`,
      [
        FORM,
        id,
        extra.first ?? "Pat",
        chapters,
        extra.left ?? [],
        extra.token ?? `inv-tok-${(n += 1)}`,
      ],
    );
  };
  const picks = async (email) =>
    (
      await fn(`select public.council_interest_form_picks($1, $2)`, [
        IFC,
        email,
      ])
    ).sort();
  const listed = async () => {
    const list = await fn(`select public.council_master_list($1, null, $2)`, [
      IFC,
      USER,
    ]);
    const names = new Map(
      list.chapters.map((c) => [
        c.id,
        c.invited ? `${c.name} (invited)` : c.name,
      ]),
    );
    return list.people
      .map(
        (p) =>
          `${p.first_name}:${p.picks.map((x) => names.get(x.chapter_id)).sort()}`,
      )
      .sort();
  };
  const held = async () =>
    (
      await all(
        `select n.first_name || ':' || d.org_name as line from council_invite_picks p
           join pnms n on n.id = p.pnm_id
           join council_chapter_invites i on i.id = p.invite_id
           join chapter_directory d on d.id = i.directory_id
          where i.council_id = $1 order by 1`,
        [IFC],
      )
    ).map((r) => r.line);

  const state = await fn(`select public.council_interest_form_state($1)`, [
    IFC,
  ]);
  const first = await send("pat@inv-tier.edu", [CH_ON, NEW, OTHER]);
  const firstPicks = await picks("pat@inv-tier.edu");
  const firstHeld = await held();
  await send("pat@inv-tier.edu", [CH_ON, NEW], { left: [OTHER] });
  const untickedHeld = await held();
  await send("sam@inv-tier.edu", [NEW, NO], {
    first: "Sam",
    token: "inv-tok-sam",
  });
  await send("lee@inv-tier.edu", [NEW, NO], { first: "Lee" });
  await send("mo@inv-tier.edu", [NEW], { first: "Mo" });
  await send("mo2@inv-tier.edu", [NEW, NO], { first: "Mo" });
  const listBefore = await listed();
  await fn(
    `select public.withdraw_interest_form('inv-tok-sam', 'chapter')`,
    [],
  );
  await db.query(`delete from pnms where school_email = 'lee@inv-tier.edu'`);
  const pnmOf = async (email) =>
    (await one(`select id from pnms where school_email = $1`, [email])).id;
  await fn(`select public.merge_pnms($1, $2, $3, $4)`, [
    IFC,
    await pnmOf("mo@inv-tier.edu"),
    await pnmOf("mo2@inv-tier.edu"),
    USER,
  ]);
  const heldAfter = await held();

  // ── Setting the chapter up ──
  const accept = async (chapter, email) =>
    (
      await all(
        `select council_id, status, proposed_by_side, notice_due_at > now() + interval '23 hours' as later
           from public.accept_council_chapter_invites($1, $2)`,
        [chapter, email],
      )
    ).map((r) => [r.council_id === IFC, r.status, r.proposed_by_side, r.later]);
  await setUp(CH_NEW, "Renamed New", DIR_NEW);
  await setUp(CH_OTHER, "Inv Other", DIR_OTHER);
  await setUp(CH_NO, "Inv No", DIR_NO);
  await db.query(
    `update council_chapter_invites set notice_due_at = now(), notice_attempts = 0 where council_id = $1`,
    [IFC],
  );
  // A setup that stopped partway is a chapter nobody got into.
  const facts = async () =>
    (await fn(`select public.council_review_facts($1)`, [IFC])).invites_waiting;
  const waitingBefore = await facts();
  const claimedStopped = (await claim()).length;
  // Each sign alone is somebody having got in.
  await db.query(`insert into members (user_id, chapter_id) values ($1, $2)`, [
    USER,
    CH_NEW,
  ]);
  await db.query(
    `insert into chapter_activation_milestones (chapter_id, milestone) values ($1, 'activation-onboarding-submitted')`,
    [CH_OTHER],
  );
  await db.query(
    `with channel as (
       insert into chat_channels (chapter_id, name, type) values ($1, 'general', 'PUBLIC') returning id
     )
     insert into chat_messages (channel_id, sender_id, content) select id, $2, 'Welcome' from channel`,
    [CH_NO, USER],
  );
  await db.query(
    `update council_chapter_invites set notice_due_at = now(), notice_attempts = 0 where council_id = $1`,
    [IFC],
  );
  const claimedSetUp = await claim();
  const waitingAfter = await facts();
  const someoneElse = await accept(CH_OTHER, "stranger@example.com");
  const founder = await accept(CH_NEW, " New@Example.com ");
  const founderAgain = await accept(CH_NEW, "new@example.com");
  const invitesOpen = await all(
    `select id from council_chapter_invites where council_id = $1`,
    [IFC],
  );

  // ── The answers ──
  const answer = (chapter, status, side = "chapter") =>
    fn(
      `select public.set_council_chapter_status($1, $2, $3, $4, $5,
         (select id from council_chapters where council_id = $1 and chapter_id = $2 and status = 'proposed'))`,
      [IFC, chapter, side, status, USER],
    );
  const joined = await answer(CH_NEW, "accepted");
  const candidates = async (chapter) =>
    (
      await all(
        `select c.display_name || ':' || c.stage || ':' || s.phone || ':' || s.class_year as line
           from rush_candidates c
           join interest_form_submissions s on s.candidate_id = c.id
          where c.chapter_id = $1 order by 1`,
        [chapter],
      )
    ).map((r) => r.line);
  const newCandidates = await candidates(CH_NEW);
  const newInterests = await one(
    `select count(*)::int as n, count(registration_id)::int as registered from pnm_interests
      where chapter_id = $1 and withdrawn_at is null`,
    [CH_NEW],
  );
  const listAfter = await listed();
  await accept(CH_NO, "no@example.com");
  const declined = await answer(CH_NO, "declined");
  const noCandidates = await candidates(CH_NO);
  const heldLast = await held();
  const left = (
    await all(
      `select d.org_name from council_chapter_invites i join chapter_directory d on d.id = i.directory_id
        where i.council_id = $1 order by 1`,
      [IFC],
    )
  ).map((r) => r.org_name);

  // ── The address's own account goes ──
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id)
     values ($1, 'Other@Example.com', 'Invited', gen_random_uuid())`,
    [INVITED],
  );
  await fn(`select public.anonymize_user($1)`, [INVITED]);
  const cleared = await one(
    `select email, notice_due_at from council_chapter_invites where id = $1`,
    [OTHER],
  );

  // ── Another account set it up, and the chapter asks for itself ──
  await send("ann@inv-tier.edu", [OTHER], { first: "Ann" });
  await send("bea@inv-tier.edu", [OTHER], { first: "Bea" });
  const ask = () =>
    fn(
      `select public.set_council_chapter_status($1, $2, 'chapter', 'proposed', $3, null)`,
      [IFC, CH_OTHER, USER],
    );
  await ask();
  await answer(CH_OTHER, "ended");
  await ask();
  await answer(CH_OTHER, "declined", "council");
  const heldThroughAsks = await held();
  await fn(`select public.interest_form_leave_chapter($1, $2, $3, false)`, [
    CH_OTHER,
    "bea@inv-tier.edu",
    await pnmOf("bea@inv-tier.edu"),
  ]);
  const heldAfterLeaving = await held();
  await ask();
  await answer(CH_OTHER, "accepted", "council");
  const askedCandidates = await candidates(CH_OTHER);

  // ── The council takes an ordinary invite back ──
  await setUp(CH_BACK, "Inv Back", DIR_BACK);
  await invite(DIR_BACK, "back@example.com");
  await fn(
    `select public.set_council_chapter_status($1, $2, 'council', 'proposed', $3, null)`,
    [IFC, CH_BACK, USER],
  );
  await answer(CH_BACK, "ended", "council");
  const takenBack = await all(
    `select id from council_chapter_invites where council_id = $1 and directory_id = $2`,
    [IFC, DIR_BACK],
  );

  const callable = (
    await db.query(
      `select f from unnest(array[
         'public.chapter_was_used(uuid)',
         'public.directory_chapter_on_frapp(uuid)',
         'public.council_invited_chapters(uuid)',
         'public.interest_form_leave_chapter(uuid, text, uuid, boolean)',
         'public.move_invite_picks()',
         'public.settle_council_chapter_invite()',
         'public.accept_council_chapter_invites(uuid, text)',
         'public.claim_council_chapter_invites(integer, uuid)'
       ]) f, unnest(array['anon', 'authenticated']) r
       where has_function_privilege(r, f, 'execute')`,
    )
  ).rows.map((r) => r.f);

  const canonical = (v) => JSON.stringify(v);
  for (const { name, got, want } of [
    {
      name: "nothing goes out before the council is approved, then each address is claimed once",
      got: [heldBack, claimedOne, claimedRest, claimedTwice],
      want: [
        [],
        [["new@example.com", true, 1]],
        [
          ["no@example.com", true, 1],
          ["nphc@example.com", true, 1],
          ["other@example.com", true, 1],
        ],
        [],
      ],
    },
    {
      name: "the form lists invited chapters beside the ones that joined, never an NPHC one",
      got: state.chapters.map((c) => [
        c.name,
        c.branding?.greek_letters ?? null,
      ]),
      want: [
        ["Inv New", "ΑΒ"],
        ["Inv No", "ΑΕ"],
        ["Inv On", null],
        ["Inv Other", "ΑΓ"],
      ],
    },
    {
      name: "ticking one holds the person, tells only chapters on Frapp, and shows as picked",
      got: [
        first.ok,
        first.picks.map((p) => p.chapter_id),
        firstPicks,
        firstHeld,
      ],
      want: [
        true,
        [CH_ON],
        [CH_ON, NEW, OTHER].sort(),
        ["Pat:Inv New", "Pat:Inv Other"],
      ],
    },
    {
      name: "unticking lets go",
      got: untickedHeld,
      want: ["Pat:Inv New"],
    },
    {
      name: "the council's list shows the invited chapter on each person",
      got: listBefore,
      want: [
        "Lee:Inv New (invited),Inv No (invited)",
        "Mo:Inv New (invited)",
        "Mo:Inv New (invited),Inv No (invited)",
        "Pat:Inv New (invited),Inv On",
        "Sam:Inv New (invited),Inv No (invited)",
      ],
    },
    {
      name: "withdrawing and deleting let go, and a merged person is held once",
      got: heldAfter,
      want: ["Mo:Inv New", "Mo:Inv No", "Pat:Inv New"],
    },
    {
      name: "a chapter somebody got into gets no more email and isn't waiting, and a setup that stopped partway does",
      got: [claimedStopped, waitingBefore, claimedSetUp, waitingAfter],
      want: [4, 4, [["nphc@example.com", true, 1]], 1],
    },
    {
      name: "only the invited address's chapter gets the council's invite, once",
      got: [someoneElse, founder, founderAgain, invitesOpen.length],
      want: [[], [[true, "proposed", "council", true]], [], 4],
    },
    {
      name: "joining gives the chapter everyone held, in New, with their details",
      got: [joined.ok, newCandidates, newInterests, listAfter],
      want: [
        true,
        ["Mo Doe:new:5185550100:2030", "Pat Doe:new:5185550100:2030"],
        { n: 2, registered: 2 },
        ["Mo:Inv No (invited),Renamed New", "Pat:Inv On,Renamed New"],
      ],
    },
    {
      name: "a no drops them, and the answered invites are gone",
      got: [declined.ok, noCandidates, heldLast, left],
      want: [true, [], [], ["Inv Nphc", "Inv Other"]],
    },
    {
      name: "deleting the account it was sent to clears the address and keeps the invite",
      got: cleared,
      want: { email: null, notice_due_at: null },
    },
    {
      name: "a chapter's own request, cancelled or turned down, keeps the invite and who it holds",
      got: heldThroughAsks,
      want: ["Ann:Inv Other", "Bea:Inv Other"],
    },
    {
      name: "somebody who left the chapter itself doesn't come back as it joins",
      got: [heldAfterLeaving, askedCandidates],
      want: [["Ann:Inv Other"], ["Ann Doe:new:5185550100:2030"]],
    },
    {
      name: "the council taking its invite back takes this one too",
      got: takenBack,
      want: [],
    },
    { name: "none of it is callable by a client", got: callable, want: [] },
  ]) {
    const ok = canonical(got) === canonical(want);
    if (!ok) miss();
    console.log(
      `${ok ? "OK   " : "MISS "} ${name}${ok ? "" : `\n        ↳ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`,
    );
  }

  const CHAPTERS = [CH_ON, CH_NEW, CH_OTHER, CH_NO, CH_BACK];
  await db.query(`delete from interest_form_submissions where form_id = $1`, [
    FORM,
  ]);
  await db.query(`delete from rush_candidates where chapter_id = any($1)`, [
    CHAPTERS,
  ]);
  await db.query(`delete from pnms where school_id = $1`, [SCHOOL]);
  await db.query(`delete from chapters where id = any($1)`, [
    [...CHAPTERS, IFC],
  ]);
  await db.query(`delete from chapter_directory where id = any($1)`, [
    [DIR_NEW, DIR_OTHER, DIR_NPHC, DIR_NO, DIR_BACK],
  ]);
  await db.query(`delete from users where id = any($1)`, [[USER, INVITED]]);
  await db.query(`delete from school_email_domains where school_id = $1`, [
    SCHOOL,
  ]);
  await db.query(`delete from schools where id = $1`, [SCHOOL]);
} catch (e) {
  miss();
  console.log(
    `ERR   council chapter invites tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
