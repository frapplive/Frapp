import { db, miss } from "../harness.mjs";

// ─── Functional: bids marked by hand (20261223054924) ───────────────────────
//
// #8823: an emailed invite carries the prospect it was sent from and outlives
// them, folding two prospects moves it, and `withdrew_at` follows who asked the
// chapter to stop.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: bids marked by hand (20261223054924_rush_marks_by_hand) ===",
);
{
  const id = (n) => `a8823000-0000-4000-8000-0000000000${n}`;
  const CH = id("ca");
  const USER = id("01");
  const GIVEN = id("a1");
  // One at a chapter with no school, and one the chapter closed for its own
  // reason.
  const ASKED = {
    noSchool: id("b2"),
    passed: id("b3"),
  };
  const SCHOOL = id("d0");
  const PNM = { passed: id("d2"), fold: id("d3") };
  const FORM = id("d4");
  // The same person twice: from the form, and added by hand.
  const FOLD = { form: id("c0"), byHand: id("c1") };
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const withdrew = async (which) =>
    (
      await rows(`select withdrew_at from rush_candidates where id = $1`, [
        which,
      ])
    )[0].withdrew_at?.toISOString() ?? null;
  const signUp = (candidate, pnm, email) =>
    db.query(
      `insert into interest_form_submissions
         (form_id, chapter_id, pnm_id, candidate_id, email, first_name, last_name, consent_version, consent_boxes)
       values ($1, $2, $3, $4, $5, 'Sam', 'Lee', 'v1', '{agree_18}')`,
      [FORM, CH, pnm, candidate, email],
    );

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email) values
        ('${USER}', gen_random_uuid(), 'u8823@example.com');
      insert into chapters (id, name, university) values
        ('${CH}', 'A8823', 'U');
      insert into rush_candidates (id, chapter_id, display_name, created_by, stage, bid_state, bid_status) values
        ('${GIVEN}', '${CH}', 'P given', '${USER}', 'bid', 'extended', 'extended');
      insert into schools (id, name, short_name, status) values
        ('${SCHOOL}', 'Marks Tier School', 'MTS', 'verified');
      insert into pnms (id, school_id, school_email, first_name, last_name, created_via) values
        ('${PNM.passed}', '${SCHOOL}', 'passed@mts-tier.edu', 'Sam', 'Lee', 'interest_form'),
        ('${PNM.fold}', '${SCHOOL}', 'fold@mts-tier.edu', 'Sam', 'Lee', 'interest_form');
      insert into pnm_interests (pnm_id, chapter_id, source, withdrawn_at) values
        ('${PNM.passed}', '${CH}', 'interest_form', null),
        ('${PNM.fold}', '${CH}', 'interest_form', null);
      insert into chapter_interest_forms (id, chapter_id, slug) values
        ('${FORM}', '${CH}', 'markstier8823');
      insert into rush_candidates (id, chapter_id, display_name, created_by, origin, pnm_id, stage, closed_reason) values
        ('${ASKED.noSchool}', '${CH}', 'W no school', '${USER}', 'pnm', null, 'met', null),
        ('${ASKED.passed}', '${CH}', 'W passed', '${USER}', 'pnm', '${PNM.passed}', 'closed', 'no_response'),
        ('${FOLD.form}', '${CH}', 'F form', '${USER}', 'pnm', '${PNM.fold}', 'met', null),
        ('${FOLD.byHand}', '${CH}', 'F by hand', '${USER}', 'manual', null, 'met', null);
    `);

    const closeFor = (which, reason) =>
      db.query(
        `update rush_candidates
            set stage = case when $2::text is null then 'met' else 'closed' end,
                closed_reason = $2
          where id = $1`,
        [which, reason],
      );
    const interest = (pnm, at) =>
      db.query(
        `update pnm_interests set withdrawn_at = $2 where pnm_id = $1 and chapter_id = $3`,
        [pnm, at, CH],
      );
    await closeFor(ASKED.noSchool, "withdrew");
    await closeFor(ASKED.noSchool, null);
    const outlasts = await withdrew(ASKED.noSchool);
    await signUp(ASKED.noSchool, null, "noschool@example.com");
    check(
      "withdrawing outlasts a member reopening them, until they sign up again",
      outlasts !== null && (await withdrew(ASKED.noSchool)) === null,
      { outlasts, after: await withdrew(ASKED.noSchool) },
    );
    await interest(PNM.passed, "2026-12-20T00:00:00Z");
    const asked = await withdrew(ASKED.passed);
    await interest(PNM.passed, null);
    check(
      "someone the chapter closed for its own reason is marked when they withdraw, and not once they are back",
      asked === "2026-12-20T00:00:00.000Z" &&
        (await withdrew(ASKED.passed)) === null,
      { asked, after: await withdrew(ASKED.passed) },
    );

    const create = async (invite) =>
      (
        await rows(
          `select create_emailed_invites($1, $2, $3::jsonb, now() - interval '1 day', 100, 100) as r`,
          [
            CH,
            USER,
            JSON.stringify([
              {
                role: "New Member",
                role_id: null,
                expires_at: "2027-01-01T00:00:00Z",
                ...invite,
              },
            ]),
          ],
        )
      )[0].r.invites[0];
    const sent = await create({
      token: "t8823-5",
      email: "p@example.com",
      rush_candidate_id: GIVEN,
    });
    const plain = await create({ token: "t8823-6", email: "q@example.com" });
    check(
      "an emailed invite carries the prospect it was sent from, and one without the key carries none",
      sent.rush_candidate_id === GIVEN && plain.rush_candidate_id === null,
      { sent, plain },
    );

    const toForm = await create({
      token: "t8823-7",
      email: "fold@example.com",
      rush_candidate_id: FOLD.form,
    });
    await signUp(FOLD.form, PNM.fold, "fold@mts-tier.edu");
    await db.query(
      `update interest_form_submissions set link_candidate_id = $2 where candidate_id = $1`,
      [FOLD.form, FOLD.byHand],
    );
    await interest(PNM.fold, "2026-12-21T00:00:00Z");
    const [{ r: folded }] = await rows(
      `select link_interest_form_namesake($1, $2) as r`,
      [CH, FOLD.form],
    );
    const [moved] = await rows(
      `select rush_candidate_id from invites where id = $1`,
      [toForm.id],
    );
    check(
      "folding two prospects moves the invite, and that they withdrew, to the one that stays",
      folded.ok === true &&
        moved.rush_candidate_id === FOLD.byHand &&
        (await withdrew(FOLD.byHand)) === "2026-12-21T00:00:00.000Z",
      { folded, moved },
    );

    await db.query(`delete from rush_candidates where id = $1`, [GIVEN]);
    const [left] = await rows(
      `select rush_candidate_id, used_at from invites where id = $1`,
      [sent.id],
    );
    check(
      "an invite outlives the prospect it was sent from",
      left !== undefined && left.rush_candidate_id === null,
      { left },
    );
  } catch (e) {
    check("rush marks by hand", false, {
      error: String(e?.message ?? e).split("\n")[0],
    });
  } finally {
    await db.exec(`rollback;`);
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name} (#8823)`);
      if (r.detail !== undefined)
        console.log(`        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
