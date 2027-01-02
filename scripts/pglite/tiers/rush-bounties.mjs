import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: bounty claims keep to their places and limits, and pay once, never to their own checker (#9507) ===",
);
{
  // `take_rush_bounty` and `confirm_rush_bounty_claim` are the only things
  // that keep a bounty to its places and a member to their limit, and that
  // pay a claim once, at the price it was turned in at, never to the member
  // confirming it. Every API test mocks them; this is the CI-run proof. PGlite
  // has one connection, so the row lock that serializes two takes at once is
  // read from the function's text rather than raced.
  const CHAPTER = "a9507000-0000-4000-8000-00000000000c";
  const SEASON = "a9507000-0000-4000-8000-0000000000e1";
  const SEATED = "a9507000-0000-4000-8000-0000000000b1";
  const OPEN = "a9507000-0000-4000-8000-0000000000b2";
  const ONCE = "a9507000-0000-4000-8000-0000000000b3";
  const [A, B, C] = ["a1", "a2", "a3"].map(
    (s) => `a9507000-0000-4000-8000-0000000000${s}`,
  );

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const attempt = async (sql, params) => {
    await db.exec("savepoint s9507;");
    try {
      const { rows } = await db.query(sql, params);
      await db.exec("release savepoint s9507;");
      return { rows };
    } catch (e) {
      await db.exec("rollback to savepoint s9507;");
      return { error: String(e?.message ?? e) };
    }
  };
  const take = (bounty, member, status, note = null) =>
    attempt(
      `select * from take_rush_bounty($1, $2, $3, $4, $5, null)`,
      [bounty, CHAPTER, member, status, note],
    );
  const confirm = (claim, decider) =>
    attempt(`select * from confirm_rush_bounty_claim($1, $2, $3)`, [
      claim,
      CHAPTER,
      decider,
    ]);

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${A}', gen_random_uuid(), 'a9507a@example.test', 'A'),
        ('${B}', gen_random_uuid(), 'a9507b@example.test', 'B'),
        ('${C}', gen_random_uuid(), 'a9507c@example.test', 'C');
      insert into rush_bounty_seasons (id, chapter_id, started_by) values
        ('${SEASON}', '${CHAPTER}', '${A}');
      insert into rush_bounties (id, chapter_id, season_id, title, points, seats, posted_by) values
        ('${SEATED}', '${CHAPTER}', '${SEASON}', 'Tabling', 80, 2, '${A}');
      insert into rush_bounties (id, chapter_id, season_id, title, points, posted_by) values
        ('${OPEN}', '${CHAPTER}', '${SEASON}', 'Refer', 150, '${A}');
      insert into rush_bounties (id, chapter_id, season_id, title, points, per_member, posted_by) values
        ('${ONCE}', '${CHAPTER}', '${SEASON}', 'Flyer', 200, 1, '${A}');
    `);

    const a = await take(SEATED, A, "working");
    const b = await take(SEATED, B, "working");
    const c = await take(SEATED, C, "working");
    check(
      "two members fill a bounty of two places, and the third is refused",
      a.rows?.[0]?.status === "working" &&
        b.rows?.[0]?.status === "working" &&
        /rush_bounty\.full/.test(c.error ?? ""),
      { a, b, c },
    );

    const skip = await take(SEATED, C, "turned_in", "done");
    const noSeats = await take(OPEN, C, "working");
    check(
      "a bounty with places is taken first, and one without is turned in straight away",
      /rush_bounty\.take_first/.test(skip.error ?? "") &&
        /rush_bounty\.no_seats_to_take/.test(noSeats.error ?? ""),
      { skip, noSeats },
    );

    const first = await take(ONCE, B, "turned_in", "the flyer");
    const paid = await confirm(first.rows?.[0]?.id, A);
    const again = await take(ONCE, B, "turned_in", "another flyer");
    check(
      "a member can't pass their own limit",
      paid.rows?.[0]?.status === "confirmed" &&
        /rush_bounty\.limit_reached/.test(again.error ?? ""),
      { first, paid, again },
    );

    const claim = (await take(OPEN, C, "turned_in", "brought Sam")).rows?.[0];
    await db.query(`update rush_bounties set points = 10000 where id = $1`, [
      OPEN,
    ]);
    const own = await confirm(claim?.id, C);
    const once = await confirm(claim?.id, B);
    const twice = await confirm(claim?.id, B);
    const entries = (
      await db.query(
        `select member_id, amount, entered_by from rush_point_entries where claim_id = $1`,
        [claim?.id],
      )
    ).rows;
    check(
      "nobody confirms their own claim",
      own.rows?.length === 0,
      own,
    );
    check(
      "a claim pays once, what it was worth when turned in, not what the bounty says now",
      once.rows?.[0]?.points_paid === 150 &&
        twice.rows?.length === 0 &&
        entries.length === 1 &&
        entries[0].member_id === C &&
        entries[0].amount === 150 &&
        entries[0].entered_by === B,
      { once, twice, entries },
    );

    const moved = await attempt(
      `update rush_point_entries set amount = 1 where claim_id = $1`,
      [claim?.id],
    );
    check(
      "a ledger row is never changed",
      /append-only/.test(moved.error ?? ""),
      moved,
    );

    await db.query(`update rush_bounties set ended_at = now() where id = $1`, [
      OPEN,
    ]);
    const late = await take(OPEN, A, "turned_in", "late");
    check(
      "nothing starts on a bounty taken down",
      /rush_bounty\.ended/.test(late.error ?? ""),
      late,
    );

    const def = (
      await db.query(
        `select pg_get_functiondef('public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid)'::regprocedure) as d`,
      )
    ).rows[0].d;
    check(
      "takes on one bounty run one at a time: its row is locked first",
      /from public\.rush_bounties[\s\S]*for update/i.test(def),
      null,
    );

    const grants = (
      await db.query(
        `select
           has_function_privilege('authenticated', 'public.take_rush_bounty(uuid, uuid, uuid, text, text, uuid)', 'execute') as take_authed,
           has_function_privilege('authenticated', 'public.confirm_rush_bounty_claim(uuid, uuid, uuid)', 'execute') as confirm_authed,
           has_function_privilege('service_role', 'public.confirm_rush_bounty_claim(uuid, uuid, uuid)', 'execute') as service`,
      )
    ).rows[0];
    check(
      "only the API may call them",
      grants.take_authed === false &&
        grants.confirm_authed === false &&
        grants.service === true,
      grants,
    );
  } catch (e) {
    check(
      "rush-bounties scenario ran",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`,
      );
    }
  }
}
