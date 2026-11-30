import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: a roll-call tick counts once, and an untick offsets it (#6288) ===",
);
{
  // The API's unit suite mocks both RPCs, so what only the database can show
  // is that a tick writes one PRESENT row and one award under the same unique
  // pair a check-in uses, that it can't land beside a member's own check-in,
  // and that an untick removes only a tick's row and offsets exactly what the
  // member's attendance for the event earned (append-only ledger, so tick,
  // untick, tick comes out at one award).
  const CHAPTER = "a6288000-0000-4000-8000-00000000000c";
  const OFFICER = "a6288000-0000-4000-8000-0000000000a0";
  const TICKED = "a6288000-0000-4000-8000-0000000000a1";
  const SELF = "a6288000-0000-4000-8000-0000000000a2";
  const EVENT = "a6288000-0000-4000-8000-0000000000e1";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const tick = async (userId) =>
    (
      await db.query(
        `select id, checked_in_by, marked_by, status, check_in_time
           from roll_call_check_in($1, $2, $3, now(), 10, 'Chapter', $4)`,
        [EVENT, userId, CHAPTER, OFFICER],
      )
    ).rows;
  const untick = async (userId) =>
    (
      await db.query(
        `select undo_roll_call_check_in($1, $2, $3, 'Chapter') as undone`,
        [EVENT, userId, CHAPTER],
      )
    ).rows[0].undone;
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const ledger = (userId) =>
    one(
      `select count(*)::int as n, coalesce(sum(amount), 0)::int as total
         from point_transactions
        where user_id = $1 and category = 'ATTENDANCE' and metadata->>'event_id' = $2`,
      [userId, EVENT],
    );
  const rows = async (userId) =>
    (
      await one(
        `select count(*)::int as n from event_attendance where event_id = $1 and user_id = $2`,
        [EVENT, userId],
      )
    ).n;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${OFFICER}', gen_random_uuid(), 'a6288-o@example.test', 'Officer'),
        ('${TICKED}', gen_random_uuid(), 'a6288-t@example.test', 'Ticked'),
        ('${SELF}', gen_random_uuid(), 'a6288-s@example.test', 'Self');
      insert into events (id, chapter_id, name, start_time, end_time, point_value)
        values ('${EVENT}', '${CHAPTER}', 'Chapter', now(), now() + interval '1 hour', 10);
    `);

    const first = await tick(TICKED);
    const second = await tick(TICKED);
    const paid = await ledger(TICKED);
    check(
      "a tick writes one PRESENT row with the officer and one award; a second tick writes nothing",
      first.length === 1 &&
        first[0].status === "PRESENT" &&
        first[0].checked_in_by === OFFICER &&
        first[0].marked_by === OFFICER &&
        first[0].check_in_time !== null &&
        second.length === 0 &&
        (await rows(TICKED)) === 1 &&
        paid.n === 1 &&
        paid.total === 10,
      { first, second, paid },
    );

    await db.query(
      `select id from check_in_event($1, $2, $3, now(), 10, 'Chapter')`,
      [EVENT, SELF, CHAPTER],
    );
    const overSelf = await tick(SELF);
    const selfUndone = await untick(SELF);
    const selfPaid = await ledger(SELF);
    check(
      "a member's own check-in can't be ticked over or unticked",
      overSelf.length === 0 &&
        selfUndone === false &&
        (await rows(SELF)) === 1 &&
        selfPaid.n === 1 &&
        selfPaid.total === 10,
      { overSelf, selfUndone, selfPaid },
    );

    const undone = await untick(TICKED);
    const afterUndo = await ledger(TICKED);
    check(
      "an untick removes the row and offsets the award, keeping both ledger rows",
      undone === true &&
        (await rows(TICKED)) === 0 &&
        afterUndo.n === 2 &&
        afterUndo.total === 0,
      { undone, afterUndo },
    );

    const again = await tick(TICKED);
    const afterAgain = await ledger(TICKED);
    const twice = await untick(TICKED);
    const afterTwice = await ledger(TICKED);
    check(
      "tick, untick, tick earns the points once, and a second untick offsets only that",
      again.length === 1 &&
        afterAgain.total === 10 &&
        twice === true &&
        afterTwice.total === 0 &&
        afterTwice.n === 4,
      { afterAgain, twice, afterTwice },
    );

    await tick(TICKED);
    await db.exec(
      `update event_attendance set status = 'LATE' where event_id = '${EVENT}' and user_id = '${TICKED}';`,
    );
    const changed = await untick(TICKED);
    check(
      "a tick an officer has changed since (Late) is not unticked",
      changed === false &&
        (await rows(TICKED)) === 1 &&
        (await ledger(TICKED)).total === 10,
      { changed },
    );

    const granted = await one(
      `select
         has_function_privilege('authenticated', 'roll_call_check_in(uuid, uuid, uuid, timestamptz, integer, text, uuid)', 'execute') as tick,
         has_function_privilege('authenticated', 'undo_roll_call_check_in(uuid, uuid, uuid, text)', 'execute') as untick
       where exists (select 1 from pg_roles where rolname = 'authenticated')`,
    );
    check(
      "neither function is callable by a signed-in member directly",
      !granted || (granted.tick === false && granted.untick === false),
      { granted },
    );
  } catch (e) {
    check(
      "roll-call scenario ran",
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
