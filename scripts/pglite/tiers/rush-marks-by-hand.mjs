import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss } from "../harness.mjs";

// ─── Functional: bids marked by hand (20261223033344) ───────────────────────
//
// #8823: `rescinded` becomes `none`, `expired` becomes `extended`, no bid keeps
// an expiry day, a seat not used yet carries its prospect, and
// `create_emailed_invites` writes that link. The migration ran on an empty
// database before the tiers, so this replays its two data steps against
// seeded prospects, twice, to show they are idempotent, and pins that every
// value they don't name stays: who, when, notes, reasons, emails and hashes.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: bids marked by hand (20261223033344_rush_marks_by_hand) ===",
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
        "supabase/migrations/20261223033344_rush_marks_by_hand.sql",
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
