import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: api_morning_work_due wakes staging for morning reminders (#6213) ===");
{
  // `api_morning_work_due` (20261202204747) copies the candidate queries,
  // filters and claim keys of the sweeps that send on an hourly tick in the
  // member's 09:00 to 12:00 (task reminders, recruitment follow-up and stale,
  // the Sunday recap) and the birthday post, so nothing in the API's unit
  // suites covers it. Matching too much wakes staging every morning for
  // nothing; matching too little drops that morning's reminder while it
  // sleeps. Each guard below has a case that fails without it.
  //
  // Tuesday 2091-06-12, 12:55 UTC: the run before 13:00 UTC, which is 09:00
  // in New York (EDT), the zone a member with no settings falls back to.
  const NOW = "2091-06-12 12:55:00+00";
  const AT_10 = "2091-06-12 13:55:00+00"; // 10:00 New York
  const AT_12 = "2091-06-12 15:55:00+00"; // 12:00 New York, 09:00 Los Angeles
  const SUNDAY = "2091-06-10 12:55:00+00";
  const TODAY = "2091-06-12";
  const CHAPTER = "a6213000-0000-4000-8000-00000000000c";
  const USER = "a6213000-0000-4000-8000-0000000000a1";
  const OTHER = "a6213000-0000-4000-8000-0000000000a2";
  const MEMBER = "a6213000-0000-4000-8000-0000000000d1";
  const CHANNEL = "a6213000-0000-4000-8000-0000000000f1";
  const TASK = "a6213000-0000-4000-8000-0000000000b1";
  const CANDIDATE = "a6213000-0000-4000-8000-0000000000c1";
  const SCHOOL = "a6213000-0000-4000-8000-0000000000e1";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const read = async (fn, now) =>
    (await db.query(`select public.${fn}(timestamptz '${now}') as due`)).rows[0].due;
  // Run `sql`, read the check, and undo `sql`, so each case starts empty.
  const dueWith = async (sql, now = NOW, fn = "api_morning_work_due") => {
    await db.exec("savepoint c;");
    try {
      await db.exec(sql);
      return await read(fn, now);
    } finally {
      await db.exec("rollback to savepoint c;");
    }
  };
  const day = (offset) => `(date '${TODAY}' + ${offset})`;
  const task = (dueOffset, { dueAt, status } = {}) =>
    `insert into tasks (id, chapter_id, title, assignee_id, created_by, due_date, due_at, status)
       values ('${TASK}', '${CHAPTER}', 'T', '${USER}', '${USER}', ${day(dueOffset)}, ${dueAt ?? "null"}, '${status ?? "TODO"}');`;
  const claim = (entityType, entityId, threshold, dueDate) =>
    `insert into scheduled_notification_dispatches (chapter_id, entity_type, entity_id, threshold, due_date)
       values ('${CHAPTER}', '${entityType}', '${entityId}', '${threshold}', ${dueDate});`;
  const zone = (timeZone, quietTz = "null") =>
    `insert into user_settings (user_id, time_zone, quiet_hours_tz) values ('${USER}', ${timeZone}, ${quietTz});`;
  const candidate = (cols, vals) =>
    `insert into rush_candidates (id, chapter_id, display_name, created_by${cols}) values ('${CANDIDATE}', '${CHAPTER}', 'P', '${USER}'${vals});`;
  const followUp = (who = USER) =>
    candidate(", follow_up_on, follow_up_user_id", `, ${day(0)}, '${who}'`);
  const stale = (lastContactOffset, who = USER) =>
    candidate(", owner_id, last_contact_on", `, '${who}', ${day(lastContactOffset)}`);
  const rushOff = `update chapters set enabled_modules = enabled_modules || '{"rush": false}' where id = '${CHAPTER}';`;
  const accepted = `update rush_candidates set bid_state = 'accepted' where id = '${CANDIDATE}';`;
  const birthday = ({ month = 6, dayOfMonth = 12, visibility = "chapter", name = "Sam" } = {}) =>
    `update users set display_name = '${name}', birthday_month = ${month}, birthday_day = ${dayOfMonth}, birthday_visibility = '${visibility}' where id = '${USER}';
     update chapters set birthday_channel_id = '${CHANNEL}' where id = '${CHAPTER}';`;
  const canceled = `update chapters set subscription_status = 'canceled' where id = '${CHAPTER}';`;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email) values ('${USER}', gen_random_uuid(), 'a6213@example.test');
      insert into users (id, supabase_auth_id, email) values ('${OTHER}', gen_random_uuid(), 'a6213b@example.test');
      insert into members (id, user_id, chapter_id) values ('${MEMBER}', '${USER}', '${CHAPTER}');
      insert into chat_channels (id, chapter_id, name, type) values ('${CHANNEL}', '${CHAPTER}', 'b', 'PUBLIC');
    `);

    const cases = [
      ["nothing pending", "select 1;", false],
      // Task reminders: due tomorrow or today, then overdue, each until its claim.
      ["a task due tomorrow", task(1), true],
      ["a task due tomorrow, checked at 12:50 (not the run before an hour)", task(1), false, "2091-06-12 12:50:00+00"],
      ["a task due tomorrow, still pending before 10:00 New York", task(1), true, AT_10],
      ["a task due tomorrow, before 12:00 New York", task(1), false, AT_12],
      ["a task due tomorrow with its due-soon claim", task(1) + claim("TASK", TASK, "DUE_SOON", day(1)), false],
      ["a task due today", task(0), true],
      ["a task due in 2 days", task(2), false],
      ["a task 3 days overdue", task(-3), true],
      ["a task 3 days overdue with its overdue claim", task(-3) + claim("TASK", TASK, "OVERDUE", day(-3)), false],
      ["a task 8 days overdue", task(-8), false],
      ["a completed task due tomorrow", task(1, { status: "COMPLETED" }), false],
      ["a task due tomorrow at a time of day", task(1, { dueAt: "now()" }), false],
      // The member's zone, as `recipientTimeZone` resolves it.
      ["a task due tomorrow for a member in Los Angeles", zone("'America/Los_Angeles'") + task(1), false],
      ["the same before 09:00 in Los Angeles", zone("'America/Los_Angeles'") + task(1), true, AT_12],
      ["a task due tomorrow, zone unreadable, quiet-hours zone Los Angeles", zone("'Mars/Base'", "'America/Los_Angeles'") + task(1), false],
      ["a task due tomorrow, zone a fixed offset (falls back to New York)", zone("'+05:00'") + task(1), true],
      ["a task due tomorrow, zone an abbreviation (falls back to New York)", zone("'IST'") + task(1), true],
      ["a task due tomorrow, zone GMT+0, at 13:00 UTC", zone("'GMT+0'") + task(1), false],
      ["the same before 09:00 UTC", zone("'GMT+0'") + task(1), true, "2091-06-12 08:55:00+00"],
      // Recruitment: a follow-up due today, the stale alert once per stretch.
      ["a recruitment follow-up due today", followUp(), true],
      ["the follow-up with its claim", followUp() + claim("RUSH_CANDIDATE", CANDIDATE, "FOLLOW_UP", day(0)), false],
      ["the follow-up in a chapter with recruitment off", followUp() + rushOff, false],
      ["the follow-up on a prospect whose bid was accepted", followUp() + accepted, false],
      ["a follow-up for someone no longer in the chapter", followUp(OTHER), false],
      ["a closed prospect's follow-up", followUp() + `update rush_candidates set closed_reason = 'withdrew' where id = '${CANDIDATE}';`, false],
      ["an owned prospect with no contact for 10 days", stale(-10), true],
      ["the same with its stale claim", stale(-10) + claim("RUSH_CANDIDATE", CANDIDATE, "STALE", day(-3)), false],
      ["the same in a chapter with recruitment off", stale(-10) + rushOff, false],
      ["the same with its bid accepted", stale(-10) + accepted, false],
      ["the same owned by someone no longer in the chapter", stale(-10, OTHER), false],
      ["an owned prospect stale for more than a week", stale(-20), false],
      ["an owned prospect contacted 2 days ago", stale(-2), false],
      ["an owned prospect, no contact for 5 days, chapter stale after 3", stale(-5) + `insert into rush_settings (chapter_id, stale_days) values ('${CHAPTER}', 3);`, true],
      // Birthdays shared with the chapter, where the sweep would post.
      ["a shared birthday today", birthday(), true],
      ["a birthday kept private", birthday({ visibility: "nobody" }), false],
      ["a shared birthday already posted", birthday() + `insert into birthday_posts (chapter_id, user_id, local_date) values ('${CHAPTER}', '${USER}', ${day(0)});`, false],
      ["a shared birthday, chapter with no birthday channel", birthday() + `update chapters set birthday_channel_id = null where id = '${CHAPTER}';`, false],
      ["a shared birthday, birthday channel archived", birthday() + `update chat_channels set archived_at = now() where id = '${CHANNEL}';`, false],
      ["a shared birthday, chapter canceled", birthday() + canceled, false],
      ["a shared birthday, member with no name", birthday({ name: " " }), false],
      ["a 29 February birthday on 28 February of a common year", birthday({ month: 2, dayOfMonth: 29 }), true, "2091-02-28 13:55:00+00"],
      ["a 28 February birthday on 28 February of a common year", birthday({ month: 2, dayOfMonth: 28 }), true, "2091-02-28 13:55:00+00"],
      // The Sunday recap, keyed by last Sunday, at 09:00 only.
      ["a member on Sunday at 09:00", "select 1;", true, SUNDAY],
      ["a member on Sunday at 10:00", "select 1;", false, "2091-06-10 13:55:00+00"],
      ["a member on Saturday at 09:00", "select 1;", false, "2091-06-09 12:55:00+00"],
      ["a member on Sunday whose recap is claimed", `insert into activity_recap_pushes (chapter_id, user_id, week_first_day) values ('${CHAPTER}', '${USER}', date '2091-06-03');`, false, SUNDAY],
      ["a council member on Sunday", `insert into schools (id, name, short_name) values ('${SCHOOL}', 'S', 'S');
         update chapters set kind = 'council', council_type = 'ifc', recruitment_model = 'none', council_school_id = '${SCHOOL}', org_archetype = 'council' where id = '${CHAPTER}';`, false, SUNDAY],
      ["a canceled chapter's member on Sunday", canceled, false, SUNDAY],
      // The job's entry point: slice 2's check or this one.
      ["api_wake_due with morning work pending", task(1), true, NOW, "api_wake_due"],
      ["api_wake_due with nothing pending", "select 1;", false, NOW, "api_wake_due"],
    ];
    for (const [name, sql, expected, now, fn] of cases) {
      let got;
      try {
        got = await dueWith(sql, now, fn);
      } catch (e) {
        got = String(e?.message ?? e).split("\n")[0];
      }
      check(`${name}: ${expected ? "wakes" : "doesn't wake"}`, got === expected, { got });
    }

    // The scheduled job calls wake_api_if_due(), which reads the real clock
    // and swallows errors, so check its wiring by its definition.
    const def = (
      await db.query("select pg_get_functiondef('public.wake_api_if_due()'::regprocedure) as d")
    ).rows[0].d;
    check("wake_api_if_due asks api_wake_due", /public\.api_wake_due\(now\(\)\)/.test(def), { def: def.slice(0, 200) });
  } catch (e) {
    check("api-morning-work-due scenario ran", false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`);
    }
  }
}
