import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: an organizer's mark moves the row, the points and the excuse together (#6449) ===",
);
{
  // The API's unit suite mocks `set_event_attendance_mark`, so what only the
  // database can show is the part that matters: Here and Late pay the event's
  // points once however the mark moves, Excused and a cleared mark take back
  // exactly what was earned (append-only ledger), a mark laid over a member's
  // own check-in doesn't pay twice, Excused approves a waiting excuse and
  // anything else reopens an approved one, and "Mark all here" fills in only.
  // Study time (#8758) rides on the same row: only someone who was there has
  // any, and changing it is a change of mark that pays nothing more.
  const CHAPTER = "a6449000-0000-4000-8000-00000000000c";
  const ORGANIZER = "a6449000-0000-4000-8000-0000000000a0";
  const MEMBER = "a6449000-0000-4000-8000-0000000000a1";
  const SELF = "a6449000-0000-4000-8000-0000000000a2";
  const ASKED = "a6449000-0000-4000-8000-0000000000a3";
  const SWEPT = "a6449000-0000-4000-8000-0000000000a4";
  const DECIDED = "a6449000-0000-4000-8000-0000000000a5";
  const FRESH = "a6449000-0000-4000-8000-0000000000a6";
  const EVENT = "a6449000-0000-4000-8000-0000000000e1";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const mark = async (
    userId,
    status,
    {
      points = 10,
      time = null,
      by = ORGANIZER,
      absentWhenCleared = false,
      keepOthersAbsent = false,
      studyMinutes = null,
    } = {},
  ) =>
    (
      await one(
        `select set_event_attendance_mark($1, $2, $3, $4, $5, $6, 'Chapter', $7, false, $8, $9, $10) as r`,
        [
          EVENT,
          userId,
          CHAPTER,
          status,
          by,
          points,
          time,
          absentWhenCleared,
          keepOthersAbsent,
          studyMinutes,
        ],
      )
    ).r;
  // Without study time, as the API from before 20261222211308 calls it: the
  // new argument has a default, so that API kept working while it was replaced.
  const allHere = async (userIds, studyMinutes) =>
    (studyMinutes === undefined
      ? await one(
          `select mark_event_attendance_here(p_event_id => $1, p_user_ids => $2::uuid[], p_chapter_id => $3, p_marked_by => $4, p_point_value => 10, p_event_name => 'Chapter', p_check_in_time => now()) as ids`,
          [EVENT, userIds, CHAPTER, ORGANIZER],
        )
      : await one(
          `select mark_event_attendance_here($1, $2::uuid[], $3, $4, 10, 'Chapter', now(), $5) as ids`,
          [EVENT, userIds, CHAPTER, ORGANIZER, studyMinutes],
        )
    ).ids;
  const ledger = (userId) =>
    one(
      `select count(*)::int as n, coalesce(sum(amount), 0)::int as total
         from point_transactions
        where user_id = $1 and category = 'ATTENDANCE' and metadata->>'event_id' = $2`,
      [userId, EVENT],
    );
  const row = (userId) =>
    one(
      `select status, marked_by, marked_at, checked_in_by, check_in_time, excuse_reason, study_minutes
         from event_attendance where event_id = $1 and user_id = $2`,
      [EVENT, userId],
    );
  const excuse = (userId) =>
    one(
      `select status, decided_by, decided_at from event_excuses where event_id = $1 and user_id = $2`,
      [EVENT, userId],
    );

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${ORGANIZER}', gen_random_uuid(), 'a6449-o@example.test', 'Organizer'),
        ('${MEMBER}', gen_random_uuid(), 'a6449-m@example.test', 'Member'),
        ('${SELF}', gen_random_uuid(), 'a6449-s@example.test', 'Self'),
        ('${ASKED}', gen_random_uuid(), 'a6449-a@example.test', 'Asked'),
        ('${SWEPT}', gen_random_uuid(), 'a6449-w@example.test', 'Swept'),
        ('${DECIDED}', gen_random_uuid(), 'a6449-d@example.test', 'Decided'),
        ('${FRESH}', gen_random_uuid(), 'a6449-f@example.test', 'Fresh');
      insert into events (id, chapter_id, name, start_time, end_time, point_value)
        values ('${EVENT}', '${CHAPTER}', 'Chapter', now(), now() + interval '1 hour', 10);
    `);

    // ── Here pays once; Late keeps it; Excused and a clear take it back ──
    const here = await mark(MEMBER, "PRESENT", {
      time: new Date().toISOString(),
    });
    const hereRow = await row(MEMBER);
    const hereAgain = await mark(MEMBER, "PRESENT");
    const afterHere = await ledger(MEMBER);
    check(
      "Here writes a PRESENT row as a roll-call tick does, pays once, and a repeat writes nothing",
      here.changed === true &&
        here.attendance.status === "PRESENT" &&
        hereRow.marked_by === ORGANIZER &&
        hereRow.checked_in_by === ORGANIZER &&
        hereRow.marked_at !== null &&
        hereRow.check_in_time !== null &&
        hereAgain.changed === false &&
        hereAgain.attendance.status === "PRESENT" &&
        afterHere.n === 1 &&
        afterHere.total === 10,
      { here, hereRow, hereAgain, afterHere },
    );

    const late = await mark(MEMBER, "LATE", { points: 25 });
    const afterLate = await ledger(MEMBER);
    check(
      "Here to Late keeps the one award, and a point value changed since is not re-applied",
      late.changed === true &&
        late.attendance.status === "LATE" &&
        afterLate.n === 1 &&
        afterLate.total === 10,
      { late, afterLate },
    );

    const excused = await mark(MEMBER, "EXCUSED");
    const afterExcused = await ledger(MEMBER);
    check(
      "Late to Excused takes back exactly what was earned, keeping both ledger rows",
      excused.attendance.status === "EXCUSED" &&
        afterExcused.n === 2 &&
        afterExcused.total === 0,
      { excused, afterExcused },
    );

    const backToLate = await mark(MEMBER, "LATE");
    const afterBack = await ledger(MEMBER);
    const cleared = await mark(MEMBER, null);
    const afterClear = await ledger(MEMBER);
    const clearedAgain = await mark(MEMBER, null);
    check(
      "Excused to Late pays again; clearing removes the row and the points; a second clear writes nothing",
      afterBack.total === 10 &&
        cleared.changed === true &&
        cleared.attendance === null &&
        (await row(MEMBER)) === undefined &&
        afterClear.n === 4 &&
        afterClear.total === 0 &&
        clearedAgain.changed === false &&
        (await ledger(MEMBER)).n === 4,
      { backToLate, afterBack, cleared, afterClear, clearedAgain },
    );

    const zero = await mark(FRESH, "PRESENT", { points: 0 });
    check(
      "a mark on an event worth no points writes the row and no ledger row",
      zero.changed === true && (await ledger(FRESH)).n === 0,
      { zero },
    );

    // ── Over a member's own check-in ──
    await db.query(
      `select id from check_in_event($1, $2, $3, now(), 10, 'Chapter')`,
      [EVENT, SELF, CHAPTER],
    );
    const overSelf = await mark(SELF, "LATE");
    const selfLate = await ledger(SELF);
    const selfCleared = await mark(SELF, null);
    const selfAfter = await ledger(SELF);
    check(
      "Late over a member's own check-in doesn't pay twice, and clearing it takes the check-in's points back",
      overSelf.changed === true &&
        selfLate.n === 1 &&
        selfLate.total === 10 &&
        selfCleared.changed === true &&
        selfAfter.total === 0,
      { overSelf, selfLate, selfAfter },
    );

    // ── The excuse ──
    await db.exec(`
      insert into event_excuses (chapter_id, event_id, user_id, reason)
        values ('${CHAPTER}', '${EVENT}', '${ASKED}', 'Family event');
    `);
    const hereOverAsk = await mark(ASKED, "PRESENT");
    const askKept = await excuse(ASKED);
    await mark(ASKED, null);
    check(
      "Here on someone who asked leaves their excuse waiting, so clearing a mis-tap brings the ask back",
      hereOverAsk.excuse_approved === false &&
        askKept.status === "PENDING" &&
        (await excuse(ASKED)).status === "PENDING" &&
        (await ledger(ASKED)).total === 0,
      { hereOverAsk, askKept },
    );

    const approve = await mark(ASKED, "EXCUSED");
    const approved = await excuse(ASKED);
    const approvedRow = await row(ASKED);
    check(
      "Excused on someone who asked approves their excuse, with the organizer as decider and the reason on the row",
      approve.excuse_approved === true &&
        approved.status === "APPROVED" &&
        approved.decided_by === ORGANIZER &&
        approved.decided_at !== null &&
        approvedRow.status === "EXCUSED" &&
        approvedRow.excuse_reason === "Family event" &&
        approve.attendance.excuse_reason === "Family event",
      { approve, approved, approvedRow },
    );

    await mark(ASKED, null);
    const reopened = await excuse(ASKED);
    check(
      "clearing that Excused puts the excuse back to waiting, decision cleared",
      reopened.status === "PENDING" &&
        reopened.decided_by === null &&
        reopened.decided_at === null &&
        (await row(ASKED)) === undefined,
      { reopened },
    );

    await mark(ASKED, "EXCUSED");
    const cameAfterAll = await mark(ASKED, "PRESENT");
    const afterCame = await excuse(ASKED);
    check(
      "Excused to Here reopens the approved excuse, clears the reason and pays",
      cameAfterAll.excuse_approved === false &&
        afterCame.status === "PENDING" &&
        (await row(ASKED)).excuse_reason === null &&
        (await ledger(ASKED)).total === 10,
      { cameAfterAll, afterCame },
    );

    await db.exec(`
      insert into event_excuses (chapter_id, event_id, user_id, reason, status, decided_by, decided_at)
        values ('${CHAPTER}', '${EVENT}', '${DECIDED}', 'Slept in', 'DECLINED', '${ORGANIZER}', now());
    `);
    const overDeclined = await mark(DECIDED, "EXCUSED");
    check(
      "Excused by hand leaves a declined excuse as it was decided",
      overDeclined.excuse_approved === false &&
        (await excuse(DECIDED)).status === "DECLINED" &&
        (await row(DECIDED)).excuse_reason === null,
      { overDeclined },
    );

    // ── Mark all here fills in only ──
    await db.exec(`
      delete from event_attendance where event_id = '${EVENT}';
      insert into event_attendance (event_id, user_id, status, marked_by) values
        ('${EVENT}', '${SWEPT}', 'ABSENT', null),
        ('${EVENT}', '${DECIDED}', 'ABSENT', '${ORGANIZER}'),
        ('${EVENT}', '${ASKED}', 'EXCUSED', '${ORGANIZER}');
    `);
    await db.query(
      `select id from check_in_event($1, $2, $3, now(), 10, 'Chapter')`,
      [EVENT, SELF, CHAPTER],
    );
    const selfBefore = await ledger(SELF);
    const marked = await allHere([SWEPT, MEMBER, DECIDED, ASKED, SELF, MEMBER]);
    check(
      "Mark all here marks whoever has no mark (no row, or the sweep's absent) and nobody a person already marked",
      Array.isArray(marked) &&
        marked.length === 2 &&
        marked.includes(MEMBER) &&
        marked.includes(SWEPT) &&
        (await row(SWEPT)).status === "PRESENT" &&
        (await row(SWEPT)).marked_by === ORGANIZER &&
        (await row(MEMBER)).status === "PRESENT" &&
        (await row(DECIDED)).status === "ABSENT" &&
        (await row(ASKED)).status === "EXCUSED" &&
        (await row(SELF)).marked_by === null &&
        (await ledger(SWEPT)).total === 10 &&
        (await ledger(SELF)).total === selfBefore.total,
      { marked },
    );

    const again = await allHere([SWEPT, MEMBER]);
    check(
      "pressing it twice marks and pays nobody a second time",
      Array.isArray(again) &&
        again.length === 0 &&
        (await ledger(SWEPT)).total === 10 &&
        (await ledger(MEMBER)).total === 10,
      { again },
    );

    const overAbsent = await mark(DECIDED, "PRESENT");
    const absentCleared = await mark(SWEPT, "EXCUSED");
    await db.exec(
      `update event_attendance set status = 'ABSENT' where event_id = '${EVENT}' and user_id = '${SWEPT}';`,
    );
    const clearAbsent = await mark(SWEPT, null);
    check(
      "a single mark does overwrite an officer's absent, and clearing never removes an ABSENT row",
      overAbsent.changed === true &&
        (await row(DECIDED)).status === "PRESENT" &&
        absentCleared.changed === true &&
        clearAbsent.changed === false &&
        (await row(SWEPT)).status === "ABSENT",
      { overAbsent, clearAbsent },
    );

    // ── A clear after the sweep has passed ──
    await db.exec(`delete from event_attendance where event_id = '${EVENT}';`);
    await mark(MEMBER, "PRESENT", { time: new Date().toISOString() });
    const lateClear = await mark(MEMBER, null, { absentWhenCleared: true });
    const lateClearRow = await row(MEMBER);
    const lateClearAgain = await mark(MEMBER, null, {
      absentWhenCleared: true,
    });
    check(
      "a clear the API marks as after the close leaves the sweep's ABSENT row, with nothing left of the mark, and takes the points back",
      lateClear.changed === true &&
        lateClear.attendance.status === "ABSENT" &&
        lateClearRow.status === "ABSENT" &&
        lateClearRow.marked_by === null &&
        lateClearRow.marked_at === null &&
        lateClearRow.checked_in_by === null &&
        lateClearRow.check_in_time === null &&
        (await ledger(MEMBER)).total === 0 &&
        lateClearAgain.changed === false,
      { lateClear, lateClearRow, lateClearAgain },
    );

    await mark(ASKED, "EXCUSED");
    const askedBefore = await excuse(ASKED);
    const lateClearAsked = await mark(ASKED, null, { absentWhenCleared: true });
    check(
      "but not for a member whose excuse goes back to waiting: no row, as the sweep leaves them until someone decides",
      askedBefore.status === "APPROVED" &&
        lateClearAsked.changed === true &&
        lateClearAsked.attendance === null &&
        (await row(ASKED)) === undefined &&
        (await excuse(ASKED)).status === "PENDING",
      { askedBefore, lateClearAsked },
    );

    // ── An ABSENT another person set ──
    const OFFICER = SELF;
    await db.exec(`
      delete from event_attendance where event_id = '${EVENT}';
      insert into event_attendance (event_id, user_id, status, marked_by) values
        ('${EVENT}', '${MEMBER}', 'ABSENT', '${OFFICER}'),
        ('${EVENT}', '${SWEPT}', 'ABSENT', null),
        ('${EVENT}', '${FRESH}', 'ABSENT', '${ORGANIZER}');
    `);
    const kept = await mark(MEMBER, "PRESENT", { keepOthersAbsent: true });
    const overSweep = await mark(SWEPT, "PRESENT", { keepOthersAbsent: true });
    const overOwn = await mark(FRESH, "LATE", { keepOthersAbsent: true });
    check(
      "a creator without the permission leaves an ABSENT someone else set (and is paid nothing for it), but changes the sweep's and their own",
      kept.changed === false &&
        kept.attendance.status === "ABSENT" &&
        kept.attendance.marked_by === OFFICER &&
        (await ledger(MEMBER)).total === 0 &&
        overSweep.changed === true &&
        overOwn.changed === true &&
        (await row(FRESH)).status === "LATE",
      { kept, overSweep, overOwn },
    );

    // ── An excuse decided on the excuse stamps when ──
    await db.exec(`
      delete from event_attendance where event_id = '${EVENT}';
      delete from event_excuses where event_id = '${EVENT}';
      insert into event_attendance (event_id, user_id, status, marked_by, created_at) values
        ('${EVENT}', '${ASKED}', 'ABSENT', null, now() - interval '1 day');
      insert into event_excuses (id, chapter_id, event_id, user_id, reason) values
        ('a6449000-0000-4000-8000-0000000000f1', '${CHAPTER}', '${EVENT}', '${ASKED}', 'Late excuse'),
        ('a6449000-0000-4000-8000-0000000000f2', '${CHAPTER}', '${EVENT}', '${DECIDED}', 'Slept in');
    `);
    await db.query(
      `select id from decide_event_excuse('a6449000-0000-4000-8000-0000000000f1', $1, 'APPROVED', $2, false)`,
      [CHAPTER, ORGANIZER],
    );
    await db.query(
      `select id from decide_event_excuse('a6449000-0000-4000-8000-0000000000f2', $1, 'DECLINED', $2, true)`,
      [CHAPTER, ORGANIZER],
    );
    const approvedLate = await one(
      `select status, marked_by, marked_at > created_at as stamped_now
         from event_attendance where event_id = $1 and user_id = $2`,
      [EVENT, ASKED],
    );
    const declinedLate = await row(DECIDED);
    check(
      "approving an excuse over the sweep's ABSENT, and declining one after the close, stamp when the decider did it",
      approvedLate.status === "EXCUSED" &&
        approvedLate.marked_by === ORGANIZER &&
        approvedLate.stamped_now === true &&
        declinedLate.status === "ABSENT" &&
        declinedLate.marked_by === ORGANIZER &&
        declinedLate.marked_at !== null,
      { approvedLate, declinedLate },
    );

    // ── Study time ──
    await db.exec(`delete from event_attendance where event_id = '${EVENT}';`);
    const paidBefore = (await ledger(MEMBER)).total;
    const studied = await mark(MEMBER, "PRESENT", { studyMinutes: 120 });
    const sameAgain = await mark(MEMBER, "PRESENT", { studyMinutes: 120 });
    const fewer = await mark(MEMBER, "PRESENT", { studyMinutes: 60 });
    const studiedLate = await mark(MEMBER, "LATE", { studyMinutes: 60 });
    const paidOnce = (await ledger(MEMBER)).total - paidBefore;
    check(
      "a Here carries its study time; the same Here with other time is a change, and pays nothing more",
      studied.attendance.study_minutes === 120 &&
        sameAgain.changed === false &&
        fewer.changed === true &&
        fewer.attendance.study_minutes === 60 &&
        studiedLate.attendance.study_minutes === 60 &&
        paidOnce === 10,
      { studied, sameAgain, fewer, studiedLate, paidOnce },
    );

    const excusedStudy = await mark(MEMBER, "EXCUSED", { studyMinutes: 60 });
    await mark(MEMBER, "PRESENT", { studyMinutes: 90 });
    const clearedStudy = await mark(MEMBER, null, { absentWhenCleared: true });
    check(
      "Excused has no study time whatever was sent, and a clear that leaves an absence leaves none on it",
      excusedStudy.attendance.study_minutes === null &&
        clearedStudy.attendance.status === "ABSENT" &&
        clearedStudy.attendance.study_minutes === null,
      { excusedStudy, clearedStudy },
    );

    await mark(SELF, "PRESENT", { studyMinutes: 30 });
    const allStudied = await allHere([MEMBER, SWEPT, SELF], 120);
    check(
      "Mark all here gives its study time to whoever it marks, and leaves the time someone already has",
      allStudied.length === 2 &&
        (await row(MEMBER)).study_minutes === 120 &&
        (await row(SWEPT)).study_minutes === 120 &&
        (await row(SELF)).study_minutes === 30,
      { allStudied, self: await row(SELF) },
    );

    // ── The lock order, as text ──
    // One connection can't overlap two writers
    // (`apps/api/test/integration/attendance-marks.integration-spec.ts` does,
    // against a real database, outside CI). What CI can hold is the two
    // things that spec relies on: the excuse row is locked before the
    // attendance row is written, as `decide_event_excuse` takes them, and
    // "Mark all here" takes its members in id order.
    const source = async (name) =>
      (
        await one(
          `select prosrc from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
          [name],
        )
      ).prosrc;
    const single = await source("set_event_attendance_mark");
    const many = await source("mark_event_attendance_here");
    const excuseLock = single.search(
      /from public\.event_excuses[\s\S]*?for update/,
    );
    const firstAttendanceWrite = single.search(
      /(delete from|update|insert into) public\.event_attendance/,
    );
    const ledgerRead = single.search(/from public\.point_transactions/);
    check(
      "the mark locks the excuse row before it writes the attendance row, and reads the ledger only after that write",
      excuseLock !== -1 &&
        firstAttendanceWrite !== -1 &&
        excuseLock < firstAttendanceWrite &&
        firstAttendanceWrite < ledgerRead,
      { excuseLock, firstAttendanceWrite, ledgerRead },
    );
    check(
      "Mark all here takes its members in id order, so two presses lock rows in the same order",
      /unnest\(p_user_ids\)[\s\S]*?order by u/.test(many),
      { many: many.slice(0, 200) },
    );

    let refused = false;
    try {
      await db.exec("savepoint bad_status;");
      await mark(MEMBER, "ABSENT");
    } catch {
      refused = true;
    } finally {
      await db.exec("rollback to savepoint bad_status;").catch(() => {});
    }
    check("ABSENT is not a mark it sets", refused, { refused });

    const granted = await one(
      `select
         has_function_privilege('authenticated', 'set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean, integer)', 'execute') as one,
         has_function_privilege('authenticated', 'mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz, integer)', 'execute') as many
       where exists (select 1 from pg_roles where rolname = 'authenticated')`,
    );
    check(
      "neither function is callable by a signed-in member directly",
      !granted || (granted.one === false && granted.many === false),
      { granted },
    );
  } catch (e) {
    check(
      "attendance-marks scenario ran",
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
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 400)}`,
      );
    }
  }
}
