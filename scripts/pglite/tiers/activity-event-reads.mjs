import { db, miss } from "../harness.mjs";

// ─── Activity's event reads in one call (#6061 step 2) ───────────────────────
//
// `activity_event_reads` is called only through a faked repository in the
// Jest suites, so this is the one place CI runs its rules. What each scenario
// pins, and the edit it catches:
// - each list keeps the events that overlap its own window (`end_time` at or
//   after its start, `start_time` at or before its end), inside the chapter,
//   earliest start first;
// - the made list is the caller's own, from its cut, capped at
//   `p_made_limit`;
// - the ended list is empty when its window is null;
// - the Alumni role is the chapter's, and null when it has none;
// - the attendance is the caller's own rows on the listed events, never
//   another member's and never on an event left out;
// - only the service role may run it, and it runs as its caller
//   (`security invoker`), so it never reads past the caller's own grants.
try {
  const CH = "c6c6c6c6-0000-4000-8000-000000006061";
  const CH_OTHER = "c6c6c6c6-0000-4000-8000-000000016061";
  const ME = "c7c7c7c7-0000-4000-8000-00000000000a";
  const OTHER = "c7c7c7c7-0000-4000-8000-00000000000b";
  const ALUMNI = "c5c5c5c5-0000-4000-8000-000000000001";
  const id = (n) => `c9c9c9c9-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const E = {
    lastMonth: id(1),
    yesterday: id(2),
    tomorrow: id(3),
    nextWeek: id(4),
    farOff: id(5),
    mineSoon: id(6),
    mineLater: id(7),
    mineOver: id(8),
    elsewhere: id(9),
    elsewhereEnded: id(10),
  };
  const LABEL = Object.fromEntries(Object.entries(E).map(([k, v]) => [v, k]));
  const NOW = "2026-11-12T12:00:00Z";
  const at = (hours) => `'${NOW}'::timestamptz + interval '${hours} hours'`;
  const event = (key, chapter, startHours, by = null) =>
    `('${E[key]}', '${chapter}', '${key}', ${at(startHours)}, ${at(startHours + 1)}, ${by ? `'${by}'` : "null"})`;
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Activity events', 'U'), ('${CH_OTHER}', 'Activity events other', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${ME}', gen_random_uuid(), 'event-reads-me@example.com', 'Me'),
      ('${OTHER}', gen_random_uuid(), 'event-reads-other@example.com', 'Other');
    insert into members (user_id, chapter_id) values
      ('${ME}', '${CH}'), ('${OTHER}', '${CH}'), ('${ME}', '${CH_OTHER}');
    insert into roles (id, chapter_id, name, is_system, system_key) values
      ('${ALUMNI}', '${CH}', 'Alumni', true, 'ALUMNI');
    insert into events (id, chapter_id, name, start_time, end_time, created_by) values
      ${event("lastMonth", CH, -24 * 20)},
      ${event("yesterday", CH, -24)},
      ${event("tomorrow", CH, 24)},
      ${event("nextWeek", CH, 24 * 7)},
      ${event("farOff", CH, 24 * 40)},
      ${event("mineSoon", CH, 48, ME)},
      ${event("mineLater", CH, 24 * 30, ME)},
      ${event("mineOver", CH, -48, ME)},
      ${event("elsewhere", CH_OTHER, 24, ME)},
      ${event("elsewhereEnded", CH_OTHER, -24, ME)};
    insert into event_attendance (event_id, user_id, status) values
      ('${E.tomorrow}', '${ME}', 'EXCUSED'),
      ('${E.tomorrow}', '${OTHER}', 'PRESENT'),
      ('${E.mineLater}', '${ME}', 'PRESENT'),
      ('${E.lastMonth}', '${ME}', 'PRESENT'),
      ('${E.farOff}', '${ME}', 'PRESENT'),
      ('${E.elsewhere}', '${ME}', 'PRESENT'),
      ('${E.elsewhereEnded}', '${ME}', 'PRESENT');
  `);

  // Invited: a day back to two weeks ahead. Made: from now, at most `limit`.
  // Ended: the last 30 days up to now. Each, or none (`events: false` is a
  // chapter with Events off; `ended: false`, a caller who writes no minutes).
  const read = async (
    user,
    chapter,
    { limit = 50, ended = true, events = true } = {},
  ) =>
    (
      await db.query(
        `select public.activity_event_reads(
           $1, $2,
           case when $6 then $3::timestamptz - interval '1 day' end,
           case when $6 then $3::timestamptz + interval '14 days' end,
           case when $6 then $3::timestamptz end, $4,
           case when $5 then $3::timestamptz - interval '30 days' end,
           case when $5 then $3::timestamptz end
         ) as r`,
        [chapter, user, NOW, limit, ended, events],
      )
    ).rows[0].r;
  const names = (rows) => rows.map((r) => LABEL[r.id] ?? r.id).join(",");

  const all = await read(ME, CH);
  const one = await read(ME, CH, { limit: 1, ended: false });
  const other = await read(OTHER, CH_OTHER);
  const eventsOff = await read(ME, CH, { events: false });
  const roles = (
    await db.query(
      `select rolname from pg_roles where rolname in ('authenticated', 'service_role')`,
    )
  ).rows.map((r) => r.rolname);
  const signature =
    "public.activity_event_reads(uuid,uuid,timestamptz,timestamptz,timestamptz,integer,timestamptz,timestamptz)";
  const grants = (
    await db.query(
      `select r as role, has_function_privilege(r, '${signature}', 'execute') as ok
         from unnest($1::text[]) r order by r`,
      [roles],
    )
  ).rows
    .map((r) => `${r.role}=${r.ok}`)
    .join(" ");
  const definer = (
    await db.query(
      `select prosecdef from pg_proc where oid = '${signature}'::regprocedure`,
    )
  ).rows[0].prosecdef;
  const wantGrants = roles
    .sort()
    .map((r) => `${r}=${r === "service_role"}`)
    .join(" ");

  const SCENARIOS = [
    {
      name: "invited: the chapter's events on its window, earliest first",
      got: names(all.invited),
      want: "yesterday,tomorrow,mineSoon,nextWeek",
    },
    {
      name: "made: the caller's own from the cut, earliest first",
      got: names(all.made),
      want: "mineSoon,mineLater",
    },
    {
      name: "made is capped at the limit",
      got: names(one.made),
      want: "mineSoon",
    },
    {
      name: "ended: the chapter's events on Minutes' window, earliest first",
      got: names(all.ended),
      want: "lastMonth,mineOver,yesterday",
    },
    {
      name: "no ended window reads no ended events",
      got: String(one.ended.length),
      want: "0",
    },
    {
      name: "no invited or made window (Events off) reads neither, and their attendance",
      got: `${names(eventsOff.invited)}|${names(eventsOff.made)}|${names(eventsOff.ended)}|${eventsOff.attendance
        .map((r) => LABEL[r.event_id])
        .sort()
        .join(",")}`,
      want: "||lastMonth,mineOver,yesterday|lastMonth",
    },
    {
      name: "the Alumni role is the chapter's, and null when it has none",
      got: `${all.alumni_role_id} | ${other.alumni_role_id}`,
      want: `${ALUMNI} | null`,
    },
    {
      name: "attendance: the caller's rows on the listed events only",
      got: all.attendance
        .map((r) => `${LABEL[r.event_id]}:${r.status}:${r.user_id === ME}`)
        .sort()
        .join(","),
      want: "lastMonth:PRESENT:true,mineLater:PRESENT:true,tomorrow:EXCUSED:true",
    },
    {
      name: "a row comes back with every column, as a table read gives it",
      got: Object.keys(all.invited[0]).includes("check_in_opens_minutes")
        ? "yes"
        : "no",
      want: "yes",
    },
    {
      name: "only the service role may run it",
      got: grants,
      want: wantGrants,
    },
    {
      name: "it runs as its caller (security invoker), not as its owner",
      got: String(definer),
      want: "false",
    },
  ];
  for (const s of SCENARIOS) {
    if (s.got === s.want) {
      console.log(`OK    ${s.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${s.name}\n        ↳ expected ${s.want}, got ${s.got}`,
      );
    }
  }

  await db.exec(`
    delete from chapters where id in ('${CH}', '${CH_OTHER}');
    delete from users where id in ('${ME}', '${OTHER}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  activity event reads\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
