import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss } from "../harness.mjs";

// ─── Functional: what old bids left is wiped (wipe_old_bid_data) ────────────
//
// #8902: the marks sending a bid made go, with the seats nobody used and every
// column, table and function only sending wrote. A mark made by hand stays as it
// was, whatever the bid under it was, and so does Joined on a member.
//
// The migration ran on an empty database before the tiers, so this puts back
// what it dropped, by running the two migrations that added it again (both skip
// what exists), seeds one prospect in each state and runs the file.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: what old bids left is wiped (#8902) ===");
{
  const id = (n) => `a8902000-0000-4000-8000-0000000000${n}`;
  const CH = id("ca");
  const USER = id("01");
  const SCHOOL = id("d0");
  const OLD = {
    extended: id("a1"),
    undated: id("a2"),
    accepted: id("a3"),
    joined: id("a4"),
    declined: id("a5"),
    expired: id("a6"),
    rescinded: id("a7"),
    takenBack: id("a8"),
    // Joined was taken back by hand, which left the old bid's own mark.
    putBack: id("a9"),
  };
  const KEPT = {
    given: id("b1"),
    joinedOnOldBid: id("b2"),
    saidNo: id("b3"),
    member: id("b4"),
  };
  const PNM = { old: id("d1"), given: id("d2") };
  const SEAT = {
    unused: id("e1"),
    used: id("e2"),
    plain: id("e3"),
    revoked: id("e4"),
  };
  const CLASS = id("f1");
  const DIR = join(process.cwd(), "supabase/migrations");
  const migration = (name) =>
    readFileSync(
      join(
        DIR,
        readdirSync(DIR).find((file) => file.endsWith(`_${name}.sql`)),
      ),
      "utf8",
    );
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const MARK = `bid_state, bid_status, bid_extended_at, bid_extended_by,
    bid_answered_at, bid_answered_by, bid_answered_via, bid_expires_at`;
  const REST = "display_name, stage, closed_reason, user_id, pnm_id";
  const read = (which, columns) =>
    rows(
      `select ${columns} from rush_candidates where id = any($1) order by id`,
      [Object.values(which)],
    );

  try {
    await db.exec("begin;");
    await db.exec(migration("rush_bids_and_settings"));
    await db.exec(migration("rush_bid_seats"));
    await db.exec(`
      insert into users (id, supabase_auth_id, email) values
        ('${USER}', gen_random_uuid(), 'u8902@example.com');
      insert into chapters (id, name, university) values ('${CH}', 'A8902', 'U');
      insert into members (user_id, chapter_id) values ('${USER}', '${CH}');
      insert into chapter_pledge_classes (id, chapter_id, name, position) values
        ('${CLASS}', '${CH}', 'Alpha', 1);
      insert into schools (id, name, short_name, status) values
        ('${SCHOOL}', 'Wipe Tier School', 'WTS', 'verified');
      insert into pnms (id, school_id, school_email, first_name, last_name, created_via) values
        ('${PNM.old}', '${SCHOOL}', 'old@wts-tier.edu', 'Sam', 'Lee', 'interest_form'),
        ('${PNM.given}', '${SCHOOL}', 'given@wts-tier.edu', 'Sam', 'Lee', 'interest_form');
      insert into pnm_interests (pnm_id, chapter_id, source) values
        ('${PNM.old}', '${CH}', 'interest_form'), ('${PNM.given}', '${CH}', 'interest_form');
      insert into invites (id, token, chapter_id, role, expires_at, created_by, used_at, email) values
        ('${SEAT.unused}', 't8902-1', '${CH}', 'New Member', now() + interval '7 days', '${USER}', null, 'seat@example.com'),
        ('${SEAT.used}', 't8902-2', '${CH}', 'New Member', now() + interval '7 days', '${USER}', now(), 'used@example.com'),
        ('${SEAT.plain}', 't8902-3', '${CH}', 'New Member', now() + interval '7 days', '${USER}', null, 'plain@example.com'),
        ('${SEAT.revoked}', 't8902-4', '${CH}', 'New Member', now() + interval '7 days', '${USER}', now(), 'revoked@example.com');
      update invites set revoked_at = now() where id = '${SEAT.revoked}';
      insert into rush_candidates
        (id, chapter_id, display_name, created_by, stage, closed_reason, pnm_id, bid_state, bid_status,
         bid_extended_at, bid_extended_by, bid_expires_at, bid_answered_at, bid_answered_by, bid_answered_via,
         bid_token_hash, bid_decline_note, bid_invite_id, pledge_class_id) values
        ('${OLD.extended}', '${CH}', 'O extended', '${USER}', 'bid', null, '${PNM.old}', 'extended', 'extended',
         '2026-12-20T00:00:00Z', '${USER}', '2026-12-27T00:00:00Z', null, null, null, 'h8902-1', null, null, '${CLASS}'),
        ('${OLD.undated}', '${CH}', 'O undated', '${USER}', 'bid', null, null, 'extended', 'extended',
         null, null, null, null, null, null, null, null, null, null),
        ('${OLD.accepted}', '${CH}', 'O accepted', '${USER}', 'bid', null, null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', '2026-12-17T00:00:00Z', '2026-12-12T00:00:00Z', null, 'pnm', 'h8902-2', null, '${SEAT.unused}', '${CLASS}'),
        ('${OLD.joined}', '${CH}', 'O joined', '${USER}', 'bid', null, null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, '2026-12-12T00:00:00Z', '${USER}', 'member', null, null, '${SEAT.used}', null),
        ('${OLD.declined}', '${CH}', 'O declined', '${USER}', 'closed', 'not_interested', null, 'declined', 'none',
         '2026-12-10T00:00:00Z', '${USER}', '2026-12-17T00:00:00Z', '2026-12-13T00:00:00Z', null, 'pnm', null, 'Going elsewhere', null, null),
        ('${OLD.expired}', '${CH}', 'O expired', '${USER}', 'bid', null, null, 'expired', 'none',
         '2026-12-01T00:00:00Z', '${USER}', '2026-12-08T00:00:00Z', '2026-12-08T01:00:00Z', null, 'system', 'h8902-3', null, null, null),
        ('${OLD.rescinded}', '${CH}', 'O rescinded', '${USER}', 'bid', null, null, 'rescinded', 'none',
         '2026-12-01T00:00:00Z', '${USER}', '2026-12-08T00:00:00Z', '2026-12-05T00:00:00Z', '${USER}', 'member', null, null, null, null),
        ('${OLD.takenBack}', '${CH}', 'O taken back', '${USER}', 'met', null, null, 'none', 'none',
         '2026-12-01T00:00:00Z', '${USER}', null, '2026-12-05T00:00:00Z', '${USER}', 'member', null, null, null, null),
        ('${OLD.putBack}', '${CH}', 'O put back', '${USER}', 'bid', null, null, 'extended', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, null, null, null, null, null, '${SEAT.revoked}', null),
        ('${KEPT.given}', '${CH}', 'H given', '${USER}', 'bid', null, '${PNM.given}', 'extended', 'extended',
         '2026-12-23T15:20:40Z', '${USER}', null, null, null, null, null, null, null, null),
        ('${KEPT.joinedOnOldBid}', '${CH}', 'H joined', '${USER}', 'bid', null, null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, '2026-12-24T00:00:00Z', '${USER}', 'member', null, null, null, null),
        ('${KEPT.saidNo}', '${CH}', 'H said no', '${USER}', 'closed', 'not_interested', null, 'declined', 'none',
         '2026-12-24T00:00:00Z', '${USER}', null, '2026-12-25T00:00:00Z', '${USER}', 'member', null, null, null, null),
        ('${KEPT.member}', '${CH}', 'K member', '${USER}', 'bid', null, null, 'accepted', 'extended',
         '2026-12-10T00:00:00Z', '${USER}', null, '2026-12-12T00:00:00Z', null, 'pnm', null, null, null, null);
      update rush_candidates set user_id = '${USER}' where id = '${KEPT.member}';
      insert into rush_bid_confirmations (candidate_id, chapter_id, email, token_hash) values
        ('${OLD.extended}', '${CH}', 'open@example.com', 'c8902-1');
    `);
    const kept = await read(KEPT, `${MARK}, ${REST}`);
    const oldRest = await read(OLD, REST);
    const council = async () =>
      Object.fromEntries(
        (
          await rows(
            `select pnm_id, bid_state from pnm_interests where pnm_id = any($1)`,
            [Object.values(PNM)],
          )
        ).map((r) => [r.pnm_id, r.bid_state]),
      );
    const councilBefore = await council();

    await db.exec(migration("wipe_old_bid_data"));

    const wiped = await read(OLD, MARK);
    check(
      "every mark from before marking by hand reads as no bid given, with nobody and no day on it",
      wiped.length === Object.keys(OLD).length &&
        wiped.every(
          ({ bid_state, bid_status, ...rest }) =>
            bid_state === "none" &&
            bid_status === "none" &&
            Object.values(rest).every((value) => value === null),
        ),
      wiped,
    );
    check(
      "their name, stage and links stay",
      same(await read(OLD, REST), oldRest),
    );
    check(
      "a mark made by hand stays as it was, on an old bid too, and so does Joined on a member",
      same(await read(KEPT, `${MARK}, ${REST}`), kept),
      kept,
    );
    const councilAfter = await council();
    check(
      "a council's list drops the old bid and keeps the one given by hand",
      councilBefore[PNM.old] === "extended" &&
        councilAfter[PNM.old] === "none" &&
        councilAfter[PNM.given] === "extended",
      { councilBefore, councilAfter },
    );
    const left = (
      await rows(`select id from invites where id = any($1) order by id`, [
        Object.values(SEAT),
      ])
    ).map((r) => r.id);
    check(
      "a seat nobody joined with goes, revoked or not; a used one and a plain invite stay",
      same(left, [SEAT.used, SEAT.plain]),
      left,
    );
    const [gone] = await rows(`
      select to_regclass('public.rush_bid_confirmations') as confirmations,
             to_regprocedure('public.expire_rush_bids(timestamptz)') as expiry,
             (select coalesce(array_agg(table_name || '.' || column_name order by 1), '{}')
                from information_schema.columns
               where table_schema = 'public'
                 and ((table_name = 'rush_candidates'
                       and column_name in ('bid_acceptance_recorded_at', 'bid_acceptance_recorded_by',
                         'bid_rescind_reason', 'bid_invite_sent', 'bid_token_hash', 'bid_invite_id',
                         'pledge_class_id', 'bid_decline_note', 'bid_disowned_at'))
                   or (table_name = 'rush_settings'
                       and column_name in ('bid_expiry_days', 'new_member_class_id', 'bid_night_screen'))
                   or (table_name = 'chapter_pledge_classes' and column_name = 'channel_id'))) as columns
    `);
    check(
      "the table, the expiry and the columns are gone",
      gone.confirmations === null &&
        gone.expiry === null &&
        gone.columns.length === 0,
      gone,
    );
    // The API before this one writes null to it with every bid given.
    await db.query(
      `update rush_candidates set bid_state = 'extended', bid_status = 'extended', bid_expires_at = null where id = $1`,
      [OLD.takenBack],
    );
    check("the API before this one can still mark a bid given", true);
  } catch (e) {
    check("wipe old bid data", false, {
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
      console.log(`MISS  ${r.name} (#8902)`);
      if (r.detail !== undefined)
        console.log(`        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
