import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss } from "../harness.mjs";

// ─── Functional: bids marked by hand (20261223054924) ───────────────────────
//
// #8823: `rescinded` becomes `none`, `expired` becomes `extended`, no bid keeps
// an expiry day, a seat not used yet carries its prospect,
// `create_emailed_invites` writes that link and folding two prospects moves it,
// and `withdrew_at` follows who asked the chapter to stop. The migration ran on
// an empty database before the tiers, so this replays it from its data steps on
// against seeded prospects, twice, to show they are idempotent, and pins that
// every value they don't name stays: who, when, notes, reasons, emails and
// hashes.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: bids marked by hand (20261223054924_rush_marks_by_hand) ===",
);
{
  const id = (n) => `a8823000-0000-4000-8000-0000000000${n}`;
  const CH = { a: id("ca"), b: id("cb") };
  const USER = id("01");
  // One prospect in each old state, a bid given in the old way, and a joined
  // one whose seat was used.
  const CAND = {
    none: id("a0"),
    extended: id("a1"),
    accepted: id("a2"),
    joined: id("a3"),
    declined: id("a4"),
    expired: id("a5"),
    rescinded: id("a6"),
    crossed: id("a7"),
  };
  // Who asked the chapter to stop, and who never did: one still closed for it,
  // one a member reopened since, one at a chapter with no school, and one the
  // chapter closed for its own reason.
  const ASKED = {
    closed: id("b0"),
    reopened: id("b1"),
    noSchool: id("b2"),
    passed: id("b3"),
  };
  const SCHOOL = id("d0");
  const PNM = { reopened: id("d1"), passed: id("d2"), fold: id("d3") };
  const FORM = id("d4");
  // The same person twice: from the form, and added by hand.
  const FOLD = { form: id("c0"), byHand: id("c1") };
  const INVITE = {
    unused: id("e1"),
    used: id("e2"),
    otherChapter: id("e3"),
    plain: id("e4"),
  };
  const dataSql = (() => {
    const file = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20261223054924_rush_marks_by_hand.sql",
      ),
      "utf8",
    );
    return file.slice(file.indexOf("-- 3. Seats not used yet"));
  })();
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const prospects = async () =>
    Object.fromEntries(
      (
        await rows(
          `select id, to_jsonb(c) as row from rush_candidates c where id = any($1)`,
          [Object.values(CAND)],
        )
      ).map((r) => [r.id, r.row]),
    );
  const confirmations = () =>
    rows(
      `select candidate_id, email, token_hash from rush_bid_confirmations
        where candidate_id = any($1) order by candidate_id`,
      [Object.values(CAND)],
    );
  const links = async () =>
    Object.fromEntries(
      (
        await rows(
          `select id, rush_candidate_id from invites where id = any($1)`,
          [Object.values(INVITE)],
        )
      ).map((r) => [r.id, r.rush_candidate_id]),
    );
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
      [FORM, CH.a, pnm, candidate, email],
    );
  const without = (row, keys) =>
    Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email) values
        ('${USER}', gen_random_uuid(), 'u8823@example.com');
      insert into chapters (id, name, university) values
        ('${CH.a}', 'A8823', 'U'), ('${CH.b}', 'B8823', 'U');
      insert into invites (id, token, chapter_id, role, expires_at, created_by, used_at, email) values
        ('${INVITE.unused}', 't8823-1', '${CH.a}', 'New Member', now() + interval '7 days', '${USER}', null, 'seat@example.com'),
        ('${INVITE.used}', 't8823-2', '${CH.a}', 'New Member', now() + interval '7 days', '${USER}', now(), null),
        ('${INVITE.otherChapter}', 't8823-3', '${CH.b}', 'New Member', now() + interval '7 days', '${USER}', null, null),
        ('${INVITE.plain}', 't8823-4', '${CH.a}', 'New Member', now() + interval '7 days', '${USER}', null, null);
      insert into rush_candidates
        (id, chapter_id, display_name, created_by, stage, closed_reason, bid_state, bid_status,
         bid_extended_at, bid_extended_by, bid_expires_at, bid_answered_at, bid_answered_by,
         bid_answered_via, bid_rescind_reason, bid_decline_note, bid_token_hash, bid_invite_id) values
        ('${CAND.none}', '${CH.a}', 'P none', '${USER}', 'new', null, 'none', 'none',
         null, null, null, null, null, null, null, null, null, null),
        ('${CAND.extended}', '${CH.a}', 'P extended', '${USER}', 'bid', null, 'extended', 'extended',
         '2026-12-20T00:00:00Z', '${USER}', '2026-12-27T00:00:00Z', null, null, null, null, null, 'h8823-1', null),
        ('${CAND.accepted}', '${CH.a}', 'P accepted', '${USER}', 'bid', null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', '2026-12-17T00:00:00Z', '2026-12-12T00:00:00Z', null, 'pnm', null, null, 'h8823-2', '${INVITE.unused}'),
        ('${CAND.joined}', '${CH.a}', 'P joined', '${USER}', 'bid', null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, '2026-12-12T00:00:00Z', '${USER}', 'member', null, null, null, '${INVITE.used}'),
        ('${CAND.declined}', '${CH.a}', 'P declined', '${USER}', 'closed', 'not_interested', 'declined', 'none',
         '2026-12-10T00:00:00Z', '${USER}', '2026-12-17T00:00:00Z', '2026-12-13T00:00:00Z', null, 'pnm', null, 'Going elsewhere', null, null),
        ('${CAND.expired}', '${CH.a}', 'P expired', '${USER}', 'bid', null, 'expired', 'none',
         '2026-12-01T00:00:00Z', '${USER}', '2026-12-08T00:00:00Z', '2026-12-08T01:00:00Z', null, 'system', null, null, 'h8823-3', null),
        ('${CAND.rescinded}', '${CH.a}', 'P rescinded', '${USER}', 'bid', null, 'rescinded', 'none',
         '2026-12-01T00:00:00Z', '${USER}', '2026-12-08T00:00:00Z', '2026-12-05T00:00:00Z', '${USER}', 'member', 'Sent by mistake', null, null, null),
        ('${CAND.crossed}', '${CH.a}', 'P crossed', '${USER}', 'bid', null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, '2026-12-12T00:00:00Z', '${USER}', 'member', null, null, null, '${INVITE.otherChapter}');
      insert into rush_bid_confirmations (candidate_id, chapter_id, email, token_hash) values
        ('${CAND.extended}', '${CH.a}', 'open@example.com', 'c8823-1'),
        ('${CAND.expired}', '${CH.a}', 'late@example.com', 'c8823-2');
      insert into schools (id, name, short_name, status) values
        ('${SCHOOL}', 'Marks Tier School', 'MTS', 'verified');
      insert into pnms (id, school_id, school_email, first_name, last_name, created_via) values
        ('${PNM.reopened}', '${SCHOOL}', 'reopened@mts-tier.edu', 'Sam', 'Lee', 'interest_form'),
        ('${PNM.passed}', '${SCHOOL}', 'passed@mts-tier.edu', 'Sam', 'Lee', 'interest_form'),
        ('${PNM.fold}', '${SCHOOL}', 'fold@mts-tier.edu', 'Sam', 'Lee', 'interest_form');
      insert into pnm_interests (pnm_id, chapter_id, source, withdrawn_at) values
        ('${PNM.reopened}', '${CH.a}', 'interest_form', '2026-12-05T00:00:00Z'),
        ('${PNM.passed}', '${CH.a}', 'interest_form', null),
        ('${PNM.fold}', '${CH.a}', 'interest_form', null);
      insert into chapter_interest_forms (id, chapter_id, slug) values
        ('${FORM}', '${CH.a}', 'markstier8823');
      insert into rush_candidates (id, chapter_id, display_name, created_by, origin, pnm_id, stage, closed_reason) values
        ('${ASKED.closed}', '${CH.a}', 'W closed', '${USER}', 'manual', null, 'closed', 'withdrew'),
        ('${ASKED.reopened}', '${CH.a}', 'W reopened', '${USER}', 'pnm', '${PNM.reopened}', 'met', null),
        ('${ASKED.noSchool}', '${CH.a}', 'W no school', '${USER}', 'pnm', null, 'met', null),
        ('${ASKED.passed}', '${CH.a}', 'W passed', '${USER}', 'pnm', '${PNM.passed}', 'closed', 'no_response'),
        ('${FOLD.form}', '${CH.a}', 'F form', '${USER}', 'pnm', '${PNM.fold}', 'met', null),
        ('${FOLD.byHand}', '${CH.a}', 'F by hand', '${USER}', 'manual', null, 'met', null);
    `);
    const before = await prospects();
    const heldBefore = await confirmations();

    await db.exec(dataSql);

    const after = await prospects();
    const state = (key) => [
      after[CAND[key]].bid_state,
      after[CAND[key]].bid_status,
    ];
    check(
      "a bid taken back is not given",
      same(state("rescinded"), ["none", "none"]),
      state("rescinded"),
    );
    check(
      "a bid whose day passed was given",
      same(state("expired"), ["extended", "extended"]),
      state("expired"),
    );
    check(
      "none, given, joined and said no keep their state",
      ["none", "extended", "accepted", "joined", "declined"].every((key) =>
        same(state(key), [
          before[CAND[key]].bid_state,
          before[CAND[key]].bid_status,
        ]),
      ),
      { after },
    );
    check(
      "no bid given keeps an expiry day; every other row keeps its own",
      after[CAND.extended].bid_expires_at === null &&
        after[CAND.expired].bid_expires_at === null &&
        ["accepted", "declined", "rescinded"].every((key) =>
          same(
            after[CAND[key]].bid_expires_at,
            before[CAND[key]].bid_expires_at,
          ),
        ),
      { after },
    );
    const touched = ["bid_state", "bid_status", "bid_expires_at"];
    check(
      "every other value stays: who, when, notes, reasons and hashes",
      Object.values(CAND).every((c) =>
        same(without(after[c], touched), without(before[c], touched)),
      ),
      { before, after },
    );
    check(
      "the emails and hashes of bid confirmations stay",
      same(await confirmations(), heldBefore) && heldBefore.length === 2,
      { held: await confirmations() },
    );
    check(
      "who already asked the chapter to stop is marked so, closed for it or reopened since; nobody else is",
      (await withdrew(ASKED.closed)) !== null &&
        (await withdrew(ASKED.reopened)) === "2026-12-05T00:00:00.000Z" &&
        (await withdrew(ASKED.noSchool)) === null &&
        (await withdrew(ASKED.passed)) === null &&
        (await withdrew(CAND.declined)) === null,
    );
    const linked = await links();
    check(
      "a seat not used yet carries its prospect; a used one, another chapter's and a plain invite don't",
      linked[INVITE.unused] === CAND.accepted &&
        linked[INVITE.used] === null &&
        linked[INVITE.otherChapter] === null &&
        linked[INVITE.plain] === null,
      linked,
    );

    await db.exec(dataSql);
    check(
      "a second run changes nothing",
      same(await prospects(), after) && same(await links(), linked),
    );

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
        [pnm, at, CH.a],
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

    // The API before this one runs `expire_rush_bids` every hour until the new
    // one is live.
    await db.query(
      `select public.expire_rush_bids('2027-01-31T00:00:00Z'::timestamptz)`,
    );
    const swept = await prospects();
    check(
      "the earlier API's hourly expiry finds no bid to turn back",
      same(swept, after),
      { swept },
    );

    const create = async (invite) =>
      (
        await rows(
          `select create_emailed_invites($1, $2, $3::jsonb, now() - interval '1 day', 100, 100) as r`,
          [
            CH.a,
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
      rush_candidate_id: CAND.extended,
    });
    const plain = await create({ token: "t8823-6", email: "q@example.com" });
    check(
      "an emailed invite carries the prospect it was sent from, and one without the key carries none",
      sent.rush_candidate_id === CAND.extended &&
        plain.rush_candidate_id === null,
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
      [CH.a, FOLD.form],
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

    await db.query(`delete from rush_candidates where id = $1`, [
      CAND.extended,
    ]);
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
