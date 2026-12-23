import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss, REPO_ROOT } from "../harness.mjs";

console.log(
  "\n=== Functional: what counts as study, and who owes it (#8758) ===",
);
{
  // Every unit suite mocks these functions, so this is where their SQL runs:
  // what `study_hours_counted` calls an hour (a host's Here at an event that
  // gave minutes, and a stopped or run-out timer nobody took off), that a week
  // begins at its first instant and ends before the next one's, that a change
  // of what is owed keeps what was owed before, and that no client can read
  // any of it.
  const CHAPTER = "a8758000-0000-4000-8000-00000000000c";
  const ELSEWHERE = "a8758000-0000-4000-8000-00000000000d";
  const HOST = "a8758000-0000-4000-8000-0000000000a0";
  const MEMBER = "a8758000-0000-4000-8000-0000000000a1";
  const OTHER = "a8758000-0000-4000-8000-0000000000a2";
  const SPARE = "a8758000-0000-4000-8000-0000000000a3";
  const ZONE = "a8758000-0000-4000-8000-0000000000f1";
  const EVENTS = {
    hall: "a8758000-0000-4000-8000-0000000000e1",
    library: "a8758000-0000-4000-8000-0000000000e2",
    meeting: "a8758000-0000-4000-8000-0000000000e3",
    elsewhere: "a8758000-0000-4000-8000-0000000000e4",
    allDay: "a8758000-0000-4000-8000-0000000000e5",
  };
  /** The week of Sunday 2026-11-08, in UTC. */
  const WEEK = ["2026-11-08T00:00:00Z", "2026-11-15T00:00:00Z"];
  const CAP = 180;

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const refused = async (run) => {
    await db.exec("savepoint attempt;");
    try {
      await run();
      return null;
    } catch (e) {
      return String(e?.message ?? e);
    } finally {
      await db.exec("rollback to savepoint attempt;");
    }
  };

  const entries = async (
    users = null,
    [from, to] = [null, null],
    chapter = CHAPTER,
    zone = "UTC",
  ) =>
    (
      await one(
        `select study_hours_entries($1, $2, $3, $4::uuid[], $5, $6) as e`,
        [chapter, from, to, users, CAP, zone],
      )
    ).e;
  const totals = async (
    [from, to] = [null, null],
    chapter = CHAPTER,
    zone = "UTC",
  ) =>
    (
      await one(`select study_hours_totals($1, $2, $3, $4, $5) as t`, [
        chapter,
        from,
        to,
        CAP,
        zone,
      ])
    ).t;
  const minutesOf = async (user, window, chapter) =>
    (await entries([user], window, chapter)).reduce(
      (sum, e) => sum + e.minutes,
      0,
    );
  const mark = (event, user, status, minutes = null, chapter = CHAPTER) =>
    db.query(
      `select set_event_attendance_mark($1, $2, $3, $4, $5, 0, 'Study', null, false, false, false, $6)`,
      [event, user, chapter, status, HOST, minutes],
    );
  /** A timer row as the API writes it: no zone, no points. */
  const timer = async (
    user,
    start,
    { status = "COMPLETED", minutes = 0, end = null, chapter = CHAPTER } = {},
  ) =>
    (
      await one(
        `insert into study_sessions
           (chapter_id, user_id, status, start_time, end_time, last_heartbeat_at, total_foreground_minutes)
         values ($1, $2, $3, $4, $5, $4, $6) returning id`,
        [chapter, user, status, start, end, minutes],
      )
    ).id;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${CHAPTER}', 'C', 'U'), ('${ELSEWHERE}', 'D', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${HOST}', gen_random_uuid(), 'a8758-h@example.test', 'Host'),
        ('${MEMBER}', gen_random_uuid(), 'a8758-m@example.test', 'Member'),
        ('${OTHER}', gen_random_uuid(), 'a8758-o@example.test', 'Other'),
        ('${SPARE}', gen_random_uuid(), 'a8758-s@example.test', 'Spare');
      insert into events (id, chapter_id, name, location, start_time, end_time) values
        ('${EVENTS.hall}', '${CHAPTER}', 'Study hall', 'Library', '2026-11-08T00:00:00Z', '2026-11-08T02:00:00Z'),
        ('${EVENTS.library}', '${CHAPTER}', 'Finals study', null, '2026-11-15T00:00:00Z', '2026-11-15T02:00:00Z'),
        ('${EVENTS.meeting}', '${CHAPTER}', 'Chapter', null, '2026-11-10T00:00:00Z', '2026-11-10T01:00:00Z'),
        ('${EVENTS.elsewhere}', '${ELSEWHERE}', 'Study hall', null, '2026-11-08T00:00:00Z', '2026-11-08T02:00:00Z');
    `);

    // ── What a host's mark gives ──
    await mark(EVENTS.hall, MEMBER, "PRESENT", 120);
    await mark(EVENTS.hall, OTHER, "LATE", 60);
    await mark(EVENTS.meeting, MEMBER, "PRESENT");
    await db.query(
      `select id from check_in_event($1, $2, $3, now(), 0, 'Study')`,
      [EVENTS.hall, SPARE, CHAPTER],
    );
    const hosted = await entries();
    check(
      "a host's Here or Late counts the minutes it gave; a mark that gave none, and a member's own check-in, count nothing",
      hosted.length === 2 &&
        hosted.every(
          (e) =>
            e.kind === "hosted" &&
            e.event_id === EVENTS.hall &&
            e.name === "Study hall" &&
            e.location === "Library" &&
            e.marked_by === HOST &&
            e.removable === false,
        ) &&
        hosted.find((e) => e.user_id === MEMBER)?.minutes === 120 &&
        hosted.find((e) => e.user_id === OTHER)?.minutes === 60,
      { hosted },
    );

    await mark(EVENTS.hall, MEMBER, "PRESENT", 45);
    const fewer = await minutesOf(MEMBER);
    await mark(EVENTS.hall, MEMBER, "EXCUSED", 45);
    const excused = await minutesOf(MEMBER);
    await mark(EVENTS.hall, MEMBER, "PRESENT", 120);
    await mark(EVENTS.hall, MEMBER, null);
    const cleared = await minutesOf(MEMBER);
    await mark(EVENTS.hall, MEMBER, "PRESENT", 120);
    await db.exec(
      `update event_attendance set status = 'ABSENT' where event_id = '${EVENTS.hall}' and user_id = '${MEMBER}';`,
    );
    const absent = await minutesOf(MEMBER);
    check(
      "the same Here with fewer minutes counts fewer; Excused, a cleared mark and an absence count nothing",
      fewer === 45 && excused === 0 && cleared === 0 && absent === 0,
      { fewer, excused, cleared, absent },
    );
    await mark(EVENTS.hall, MEMBER, "PRESENT", 120);

    // ── What the timer gives ──
    const { rows: ago } = await db.query(
      `select now() - interval '10 minutes' as running,
              now() - interval '179 minutes' as nearly,
              now() - interval '180 minutes' as ran_out,
              now() - interval '2 days' as forgotten`,
    );
    const times = ago[0];
    const stopped = await timer(SPARE, "2026-11-09T18:00:00Z", {
      minutes: 47,
      end: "2026-11-09T18:47:00Z",
    });
    const alone = await entries([SPARE]);
    check(
      "a stopped timer counts the minutes it was stopped with, with no event and no host",
      alone.length === 1 &&
        alone[0].kind === "alone" &&
        alone[0].id === stopped &&
        alone[0].minutes === 47 &&
        alone[0].event_id === null &&
        alone[0].name === null &&
        alone[0].marked_by === null &&
        alone[0].removable === true &&
        Date.parse(alone[0].ends_at) === Date.parse("2026-11-09T18:47:00Z"),
      { alone },
    );

    await timer(SPARE, "2026-11-09T20:00:00Z", {
      end: "2026-11-09T20:00:30Z",
    });
    const underAMinute = await minutesOf(SPARE);
    const running = {};
    for (const name of ["running", "nearly", "ran_out", "forgotten"]) {
      const id = await timer(OTHER, times[name], { status: "ACTIVE" });
      const own = (await entries([OTHER])).filter((e) => e.id === id);
      running[name] = {
        minutes: own.reduce((sum, e) => sum + e.minutes, 0),
        lasted: own[0]
          ? (Date.parse(own[0].ends_at) - Date.parse(own[0].starts_at)) / 60000
          : null,
      };
      await db.query(`delete from study_sessions where id = $1`, [id]);
    }
    check(
      "a running timer counts nothing until its three hours are up, then three hours however long it was left",
      underAMinute === 47 &&
        running.running.minutes === 0 &&
        running.nearly.minutes === 0 &&
        running.ran_out.minutes === CAP &&
        running.forgotten.minutes === CAP &&
        running.forgotten.lasted === CAP,
      { underAMinute, running },
    );

    await db.query(
      `update study_sessions set removed_at = now(), removed_by = $2 where id = $1`,
      [stopped, HOST],
    );
    const ranOut = await timer(SPARE, times.forgotten, { status: "ACTIVE" });
    await db.query(
      `update study_sessions set removed_at = now(), removed_by = $2 where id = $1`,
      [ranOut, SPARE],
    );
    const removed = {
      minutes: await minutesOf(SPARE),
      listed: (await totals()).members.some((m) => m.user_id === SPARE),
      rows: (
        await one(
          `select count(*)::int as n from study_sessions where user_id = $1`,
          [SPARE],
        )
      ).n,
    };
    check(
      "a session taken off counts for nothing, run out or stopped, and its row stays",
      removed.minutes === 0 && removed.listed === false && removed.rows === 3,
      { removed },
    );

    await db.exec(`
      insert into study_geofences (id, chapter_id, name, coordinates)
        values ('${ZONE}', '${CHAPTER}', 'Library', '[]'::jsonb);
      insert into study_sessions
        (chapter_id, user_id, geofence_id, status, start_time, end_time, last_heartbeat_at, total_foreground_minutes, points_awarded)
      values
        ('${CHAPTER}', '${SPARE}', '${ZONE}', 'COMPLETED', '2026-11-11T18:00:00Z', '2026-11-11T19:00:00Z', '2026-11-11T19:00:00Z', 60, true),
        ('${CHAPTER}', '${SPARE}', '${ZONE}', 'EXPIRED', '2026-11-12T18:00:00Z', null, '2026-11-12T18:20:00Z', 20, false);
    `);
    const old = await entries([SPARE]);
    check(
      "sessions from the old timer still count, ending at the last it was heard from when it was never stopped, and one that earned points can't be taken off",
      old.length === 2 &&
        old[0].minutes === 20 &&
        Date.parse(old[0].ends_at) === Date.parse("2026-11-12T18:20:00Z") &&
        old[0].removable === true &&
        old[1].minutes === 60 &&
        old[1].removable === false,
      { old },
    );

    // ── The window ──
    await mark(EVENTS.library, MEMBER, "PRESENT", 90);
    await timer(MEMBER, "2026-11-14T23:59:59Z", {
      minutes: 30,
      end: "2026-11-15T00:30:00Z",
    });
    await timer(MEMBER, "2026-11-07T23:59:59Z", {
      minutes: 15,
      end: "2026-11-08T00:15:00Z",
    });
    const week = await entries([MEMBER], WEEK);
    check(
      "a session counts in the week it started in: the first instant is that week's, the last is the next one's",
      JSON.stringify(week.map((e) => e.minutes)) === "[30,120]" &&
        (await minutesOf(MEMBER, [WEEK[1], null])) === 90 &&
        (await minutesOf(MEMBER, [null, WEEK[0]])) === 15,
      { week },
    );
    const newest = (await entries()).map((e) => Date.parse(e.starts_at));
    check(
      "the list is newest first, and naming nobody asks for nobody",
      newest.every((at, i) => i === 0 || newest[i - 1] >= at) &&
        (await entries([])).length === 0,
      { newest },
    );

    // ── Another chapter ──
    await mark(EVENTS.elsewhere, MEMBER, "PRESENT", 200, ELSEWHERE);
    await timer(MEMBER, "2026-11-10T18:00:00Z", {
      minutes: 33,
      end: "2026-11-10T18:33:00Z",
      chapter: ELSEWHERE,
    });
    const here = await totals(WEEK);
    const there = await totals(WEEK, ELSEWHERE);
    const byUser = (t, id) => t.members.find((m) => m.user_id === id);
    check(
      "a chapter's totals are its own: each member's sessions and minutes, and how many events gave hours",
      here.hosted_sessions === 1 &&
        here.members.length === 3 &&
        byUser(here, MEMBER)?.sessions === 2 &&
        byUser(here, MEMBER)?.minutes === 150 &&
        byUser(here, OTHER)?.minutes === 60 &&
        byUser(here, SPARE)?.minutes === 80 &&
        there.hosted_sessions === 1 &&
        there.members.length === 1 &&
        byUser(there, MEMBER)?.minutes === 233,
      { here, there },
    );

    // ── An event set by day ──
    // Saved in Auckland, where Sunday the 15th begins on UTC's Saturday.
    await db.exec(`
      insert into events (id, chapter_id, name, timing, start_date, end_date, start_time, end_time)
        values ('${EVENTS.allDay}', '${ELSEWHERE}', 'Study day', 'all_day', '2026-11-15', '2026-11-15',
                '2026-11-14T11:00:00Z', '2026-11-15T11:00:00Z');
    `);
    await mark(EVENTS.allDay, OTHER, "PRESENT", 60, ELSEWHERE);
    const allDay = {};
    for (const [zone, sunday] of [
      ["UTC", "2026-11-15T00:00:00.000Z"],
      ["America/New_York", "2026-11-15T05:00:00.000Z"],
      ["Pacific/Auckland", "2026-11-14T11:00:00.000Z"],
    ]) {
      const read = (window) => entries([OTHER], window, ELSEWHERE, zone);
      const [entry] = await read([sunday, null]);
      allDay[zone] =
        entry?.minutes === 60 &&
        new Date(entry.starts_at).toISOString() === sunday &&
        entry.ends_at === null &&
        (await read([null, sunday])).length === 0 &&
        byUser(await totals([sunday, null], ELSEWHERE, zone), OTHER)
          ?.minutes === 60 &&
        byUser(await totals([null, sunday], ELSEWHERE, zone), OTHER) ===
          undefined;
    }
    check(
      "an all-day event counts from the start of its day where the reader is, whoever saved it",
      Object.values(allDay).every(Boolean),
      { allDay },
    );

    const none = await totals(["2020-01-01T00:00:00Z", "2020-02-01T00:00:00Z"]);
    check(
      "a window with nothing in it is empty lists and a zero, never null",
      none.hosted_sessions === 0 &&
        Array.isArray(none.members) &&
        none.members.length === 0 &&
        JSON.stringify(
          await entries(null, ["2020-01-01T00:00:00Z", "2020-02-01T00:00:00Z"]),
        ) === "[]",
      { none },
    );

    // ── Who owes ──
    const W1 = "2026-11-01";
    const W2 = "2026-11-08";
    const W3 = "2026-11-15";
    const set = async (
      users,
      minutes,
      week,
      {
        kind = "weekly",
        due = null,
        today = week,
        by = HOST,
        chapter = CHAPTER,
      } = {},
    ) =>
      (
        await one(
          `select set_study_hour_requirements($1, $2::uuid[], $3, $4, $5, $6, $7, $8) as ids`,
          [chapter, users, minutes, kind, due, week, today, by],
        )
      ).ids;
    const end = async (user, week, chapter = CHAPTER) =>
      (
        await one(`select end_study_hour_requirement($1, $2, $3) as ok`, [
          chapter,
          user,
          week,
        ])
      ).ok;
    /** A member's requirements in order, as "minutes kind from→to". */
    const history = async (user, chapter = CHAPTER) =>
      (
        await db.query(
          `select minutes, kind, starts_on::text as s, ends_on::text as e, due_on::text as d, set_by
             from study_hour_requirements
            where chapter_id = $1 and user_id = $2
            order by starts_on`,
          [chapter, user],
        )
      ).rows.map(
        (r) =>
          `${r.minutes} ${r.kind} ${r.s}→${r.e ?? ""}${r.d ? ` by ${r.d}` : ""}`,
      );

    const first = await set([MEMBER, OTHER, MEMBER], 180, W1);
    const repeat = await set([MEMBER, OTHER, SPARE], 180, W2);
    check(
      "setting hours answers who changed: everyone the first time, and later only whoever didn't already owe that",
      JSON.stringify(first) === JSON.stringify([MEMBER, OTHER]) &&
        JSON.stringify(repeat) === JSON.stringify([SPARE]) &&
        JSON.stringify(await history(MEMBER)) === `["180 weekly ${W1}→"]`,
      { first, repeat, member: await history(MEMBER) },
    );

    await set([MEMBER], 240, W1);
    const sameWeek = await history(MEMBER);
    await set([MEMBER], 120, W3);
    await set([MEMBER], 300, W3);
    const nextWeek = await history(MEMBER);
    check(
      "a change in the week it was set corrects it; a change in a later week ends it there and keeps it",
      JSON.stringify(sameWeek) === `["240 weekly ${W1}→"]` &&
        JSON.stringify(nextWeek) ===
          `["240 weekly ${W1}→${W3}","300 weekly ${W3}→"]`,
      { sameWeek, nextWeek },
    );

    await set([OTHER], 600, W2, { kind: "once", due: "2026-11-20" });
    await set([OTHER], 480, W3, { kind: "once", due: "2026-11-25" });
    const once = await history(OTHER);
    await set([OTHER], 300, "2026-11-29", { kind: "once", due: "2026-12-05" });
    const afterDue = await history(OTHER);
    await set([OTHER], 60, "2026-11-29", { by: MEMBER });
    const backToWeekly = await history(OTHER);
    check(
      "a one-time amount changed before it's due keeps its start, so hours done still count; one past due is kept and a new one starts",
      JSON.stringify(once) ===
        `["180 weekly ${W1}→${W2}","480 once ${W2}→ by 2026-11-25"]` &&
        JSON.stringify(afterDue) ===
          `["180 weekly ${W1}→${W2}","480 once ${W2}→2026-11-29 by 2026-11-25","300 once 2026-11-29→ by 2026-12-05"]` &&
        backToWeekly.at(-1) === "60 weekly 2026-11-29→",
      { once, afterDue, backToWeekly },
    );

    // The same week, on either side of the day it was due.
    const dueMidweek = { kind: "once", due: "2026-11-24" };
    await set([SPARE], 120, W3, dueMidweek);
    await set([SPARE], 180, "2026-11-22", {
      ...dueMidweek,
      today: "2026-11-24",
    });
    const onTheDay = await history(SPARE);
    await set([SPARE], 240, "2026-11-22", {
      kind: "once",
      due: "2026-11-28",
      today: "2026-11-25",
    });
    const dayAfter = await history(SPARE);
    check(
      "on the day it's due a one-time amount is still the same one; the day after, in the same week, a new one starts and the old one is kept",
      onTheDay.at(-1) === `180 once ${W3}→ by 2026-11-24` &&
        JSON.stringify(dayAfter.slice(-2)) ===
          `["180 once ${W3}→2026-11-22 by 2026-11-24","240 once 2026-11-22→ by 2026-11-28"]`,
      { onTheDay, dayAfter },
    );
    await db.query(
      `delete from study_hour_requirements where user_id = $1 and starts_on >= $2`,
      [SPARE, W3],
    );
    await db.query(
      `update study_hour_requirements set ends_on = null where user_id = $1`,
      [SPARE],
    );

    // ── Taken off ──
    await set([MEMBER], 180, W1, { chapter: ELSEWHERE });
    const offLater = await end(MEMBER, "2026-11-22");
    const offAgain = await end(MEMBER, "2026-11-22");
    const kept = await history(MEMBER);
    const offSameWeek = await end(SPARE, W2);
    const gone = await history(SPARE);
    check(
      "taking a member off ends it that week and keeps what was owed before; one set that same week leaves nothing; there is nothing to take off twice",
      offLater === true &&
        offAgain === false &&
        kept.at(-1) === `300 weekly ${W3}→2026-11-22` &&
        kept.length === 2 &&
        offSameWeek === true &&
        gone.length === 0,
      { kept, gone, offLater, offAgain, offSameWeek },
    );
    check(
      "and leaves what they owe in another chapter alone",
      JSON.stringify(await history(MEMBER, ELSEWHERE)) ===
        `["180 weekly ${W1}→"]`,
      { elsewhere: await history(MEMBER, ELSEWHERE) },
    );
    await set([MEMBER], 90, "2026-11-22");
    check(
      "someone taken off can be put back the same week",
      (await history(MEMBER)).at(-1) === "90 weekly 2026-11-22→",
      { member: await history(MEMBER) },
    );

    // ── What the table refuses ──
    const refusals = {
      due: await refused(() => set([SPARE], 60, W1, { kind: "once" })),
      weeklyDue: await refused(() => set([SPARE], 60, W1, { due: W3 })),
      pastDue: await refused(() =>
        set([SPARE], 60, W3, { kind: "once", due: W1 }),
      ),
      kind: await refused(() => set([SPARE], 60, W1, { kind: "monthly" })),
      none: await refused(() => set([SPARE], 0, W1)),
      tooMany: await refused(() => set([SPARE], 30001, W1)),
      two: await refused(() =>
        db.query(
          `insert into study_hour_requirements (chapter_id, user_id, minutes, kind, starts_on)
           values ($1, $2, 60, 'weekly', $3)`,
          [CHAPTER, MEMBER, W1],
        ),
      ),
      longMark: await refused(() => mark(EVENTS.hall, MEMBER, "PRESENT", 721)),
    };
    check(
      "a one-time amount without a day, a day on weekly hours, an amount out of range, two at once and a 13-hour mark are refused",
      Object.values(refusals).every((message) =>
        /violates (check|unique)|duplicate key/.test(message ?? ""),
      ),
      { refusals },
    );

    // ── A deleted account ──
    await db.exec(
      `update users set deleted_at = now() where id = '${MEMBER}';`,
    );
    const afterDeletion = (
      await db.query(
        `select user_id from study_hour_requirements where chapter_id in ($1, $2)`,
        [CHAPTER, ELSEWHERE],
      )
    ).rows.map((r) => r.user_id);
    check(
      "deleting an account drops what it owed in every chapter, and nobody else's",
      !afterDeletion.includes(MEMBER) && afterDeletion.includes(OTHER),
      { afterDeletion },
    );

    // ── No client ──
    const exposed = (
      await db.query(
        `select r.rolname, f.fn
           from pg_roles r
           cross join unnest(array[
             'study_hours_counted(uuid, timestamptz, timestamptz, uuid[], integer, text)',
             'study_hours_entries(uuid, timestamptz, timestamptz, uuid[], integer, text)',
             'study_hours_totals(uuid, timestamptz, timestamptz, integer, text)',
             'set_study_hour_requirements(uuid, uuid[], integer, text, date, date, date, uuid)',
             'end_study_hour_requirement(uuid, uuid, date)',
             'study_hour_requirements_drop_for_deleted_user()'
           ]) as f(fn)
          where r.rolname in ('anon', 'authenticated')
            and has_function_privilege(r.rolname, 'public.' || f.fn, 'execute')`,
      )
    ).rows;
    const roles = (
      await one(
        `select count(*)::int as n from pg_roles where rolname in ('anon', 'authenticated')`,
      )
    ).n;
    const table = await one(
      `select c.relrowsecurity as rls,
              (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
         from pg_class c where c.oid = 'public.study_hour_requirements'::regclass`,
    );
    const reads = {};
    for (const role of ["anon", "authenticated"]) {
      for (const [name, sql] of Object.entries({
        table: `select * from study_hour_requirements`,
        sessions: `select * from study_sessions`,
        rpc: `select study_hours_entries('${CHAPTER}', null, null, null, ${CAP}, 'UTC')`,
      })) {
        reads[`${role} ${name}`] = await refused(async () => {
          await db.exec(`set local role ${role};`);
          await db.exec(sql);
        });
      }
    }
    check(
      "neither a signed-in member nor the anon key can read who owes hours, a session, or call any of these",
      roles === 2 &&
        exposed.length === 0 &&
        table.rls === true &&
        table.policies === 0 &&
        Object.values(reads).every((message) =>
          /permission denied/.test(message ?? ""),
        ),
      { exposed, table, reads },
    );
  } catch (e) {
    check(
      "study-hours scenario ran",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  // ── What the migration does to a chapter already there ──
  // Replay ran it over empty tables, which proves nothing, so this feeds it
  // rows and runs the file again.
  try {
    const MIGRATION = readFileSync(
      join(
        REPO_ROOT,
        "supabase/migrations/20261222211308_study_hours_rebuilt.sql",
      ),
      "utf8",
    );
    const NONE = "a8758000-0000-4000-8000-0000000000c1";
    const NAMED = "a8758000-0000-4000-8000-0000000000c2";
    const BUSY = "a8758000-0000-4000-8000-0000000000c3";
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${NONE}', 'None', 'U'), ('${NAMED}', 'Named', 'U'), ('${BUSY}', 'Busy', 'U');
      insert into event_types (chapter_id, name, position, color_key, point_value) values
        ('${NAMED}', ' Study Hall ', 1, 'sky', 5), ('${NAMED}', 'Social', 2, 'pink', 0),
        ('${BUSY}', 'Chapter', 1, 'amber', 5), ('${BUSY}', 'Social', 7, 'coral', 0);
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${MEMBER}', gen_random_uuid(), 'a8758-m@example.test', 'Member'),
        ('${OTHER}', gen_random_uuid(), 'a8758-o@example.test', 'Other');
      insert into study_geofences (id, chapter_id, name, coordinates)
        values ('${ZONE}', '${NONE}', 'Library', '[]'::jsonb);
      insert into study_sessions
        (chapter_id, user_id, geofence_id, status, start_time, last_heartbeat_at, paused_at, total_foreground_minutes)
      values
        ('${NONE}', '${MEMBER}', '${ZONE}', 'ACTIVE', '2026-12-22T10:00:00Z', '2026-12-22T10:40:00Z', null, 40),
        ('${NONE}', '${OTHER}', '${ZONE}', 'ACTIVE', '2026-12-22T10:00:00Z', '2026-12-22T10:20:00Z', '2026-12-22T10:21:00Z', 20),
        ('${BUSY}', '${OTHER}', null, 'ACTIVE', '2026-12-22T10:00:00Z', '2026-12-22T10:00:00Z', null, 0);
    `);
    await db.exec(MIGRATION);
    const types = async () =>
      Object.groupBy(
        (
          await db.query(
            `select chapter_id, name, position, color_key, point_value, counts_study_hours as counts
               from event_types where chapter_id in ($1, $2, $3) order by position`,
            [NONE, NAMED, BUSY],
          )
        ).rows,
        (r) => r.chapter_id,
      );
    const made = await types();
    check(
      "each chapter there is gets one Study type that counts, last in its list, in a colour it isn't wearing and worth no points",
      made[NONE]?.length === 1 &&
        made[NONE][0].name === "Study" &&
        made[NONE][0].counts === true &&
        made[NONE][0].color_key === "amber" &&
        made[BUSY]?.length === 3 &&
        made[BUSY][2].name === "Study" &&
        made[BUSY][2].counts === true &&
        made[BUSY][2].color_key === "sky" &&
        made[BUSY].every((t) => t.name === "Study" || !t.counts) &&
        [made[NONE][0], made[BUSY][2]].every((t) => t.point_value === 0),
      { made },
    );
    check(
      "a chapter that already has a study type keeps it, points and all, and gets no second one",
      made[NAMED]?.length === 2 &&
        made[NAMED][0].counts === true &&
        made[NAMED][0].point_value === 5 &&
        made[NAMED][1].counts === false,
      { named: made[NAMED] },
    );
    const { rows: closed } = await db.query(
      `select status, end_time, total_foreground_minutes as minutes
         from study_sessions where chapter_id = $1 order by minutes desc`,
      [NONE],
    );
    check(
      "a session left running is closed where it was last heard from, with the minutes it had",
      closed.length === 2 &&
        closed.map((s) => s.status).join() === "EXPIRED,PAUSED_EXPIRED" &&
        closed[0].minutes === 40 &&
        new Date(closed[0].end_time).toISOString() ===
          "2026-12-22T10:40:00.000Z" &&
        closed[1].minutes === 20 &&
        new Date(closed[1].end_time).toISOString() ===
          "2026-12-22T10:21:00.000Z",
      { closed },
    );
    const { rows: alone } = await db.query(
      `select status from study_sessions where chapter_id = $1`,
      [BUSY],
    );
    check(
      "a timer with no zone is a new one, and keeps running",
      alone.length === 1 && alone[0].status === "ACTIVE",
      { alone },
    );
    await db.exec(MIGRATION);
    check(
      "running it twice makes no second type",
      JSON.stringify(await types()) === JSON.stringify(made),
      {},
    );
  } catch (e) {
    check(
      "study-hours migration replay ran",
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
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 600)}`,
      );
    }
  }
}
