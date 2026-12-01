import { db, miss } from "../harness.mjs";

// ─── Activity's Minutes reads in one call (#6061 step 2) ─────────────────────
//
// `activity_minutes_reads` is called only through a faked repository in the
// Jest suites, so this is the one place CI runs its rules. What each scenario
// pins, and the edit it catches:
// - `with_minutes` is the asked-about events with minutes of any status,
//   whoever's, inside the chapter; `no_minutes` the asked-about events marked;
// - `drafts` is the caller's own unposted minutes in the chapter, newest
//   meeting first, capped at `p_draft_limit`;
// - the drafts' facts: a recording that hasn't failed, notes that aren't
//   empty, a live recording heard from since `p_live_since`, each only on the
//   drafts returned;
// - `notes` is the caller's own rows in the chapter, and only when asked for;
// - only the service role may run it, and it runs as its caller
//   (`security invoker`), so it never reads past the caller's own grants.
try {
  const CH = "d6d6d6d6-0000-4000-8000-000000006061";
  const CH_OTHER = "d6d6d6d6-0000-4000-8000-000000016061";
  const ME = "d7d7d7d7-0000-4000-8000-00000000000a";
  const OTHER = "d7d7d7d7-0000-4000-8000-00000000000b";
  const id = (n) => `d9d9d9d9-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const E = {
    theirsDraft: id(1),
    posted: id(2),
    marked: id(3),
    open: id(4),
    mineNew: id(5),
    mineOld: id(6),
    mineMid: id(7),
    elsewhere: id(8),
  };
  const M = {
    theirsDraft: id(11),
    posted: id(12),
    mineNew: id(15),
    mineOld: id(16),
    mineMid: id(17),
    mineLoose: id(18),
    elsewhere: id(19),
  };
  const LABEL = Object.fromEntries(
    [...Object.entries(E), ...Object.entries(M)].map(([k, v]) => [v, k]),
  );
  const NOW = "2026-11-24T18:00:00Z";
  const at = (days) => `'${NOW}'::timestamptz + interval '${days} days'`;
  const event = (key, chapter, days) =>
    `('${E[key]}', '${chapter}', '${key}', ${at(days)}, ${at(days)} + interval '1 hour')`;
  const meeting = (key, chapter, eventKey, days, by, status = "draft") =>
    `('${M[key]}', '${chapter}', ${eventKey ? `'${E[eventKey]}'` : "null"}, '${key}', ${at(days)}, 'chapter', '${status}', '${by}', ${status === "posted" ? at(days) : "null"})`;
  const recording = (key, chapter, status) =>
    `('${M[key]}', '${chapter}', gen_random_uuid(), 'a.m4a', 'audio/mp4', 1, 1, now(), '${status}', ${status === "failed" ? "'x'" : "null"})`;
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Activity minutes', 'U'), ('${CH_OTHER}', 'Activity minutes other', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${ME}', gen_random_uuid(), 'minutes-reads-me@example.com', 'Me'),
      ('${OTHER}', gen_random_uuid(), 'minutes-reads-other@example.com', 'Other');
    insert into members (user_id, chapter_id) values
      ('${ME}', '${CH}'), ('${OTHER}', '${CH}'), ('${ME}', '${CH_OTHER}');
    insert into events (id, chapter_id, name, start_time, end_time) values
      ${event("theirsDraft", CH, -2)},
      ${event("posted", CH, -3)},
      ${event("marked", CH, -4)},
      ${event("open", CH, -5)},
      ${event("mineNew", CH, -1)},
      ${event("mineOld", CH, -9)},
      ${event("mineMid", CH, -6)},
      ${event("elsewhere", CH_OTHER, -2)};
    insert into meetings (id, chapter_id, event_id, event_name, event_start_time, meeting_type, status, created_by, posted_at) values
      ${meeting("theirsDraft", CH, "theirsDraft", -2, OTHER)},
      ${meeting("posted", CH, "posted", -3, ME, "posted")},
      ${meeting("mineNew", CH, "mineNew", -1, ME)},
      ${meeting("mineOld", CH, "mineOld", -9, ME)},
      ${meeting("mineMid", CH, "mineMid", -6, ME)},
      ${meeting("mineLoose", CH, null, -7, ME)},
      ${meeting("elsewhere", CH_OTHER, "elsewhere", -2, ME)};
    insert into meeting_no_minutes (event_id, chapter_id, marked_by) values
      ('${E.marked}', '${CH}', '${ME}');
    insert into meeting_recordings (meeting_id, chapter_id, upload_id, file_name, mime_type, size_bytes, duration_seconds, notice_confirmed_at, status, failure_code) values
      ${recording("mineNew", CH, "transcribing")},
      ${recording("mineMid", CH, "failed")},
      ${recording("theirsDraft", CH, "uploading")};
    insert into meeting_notes (meeting_id, chapter_id, user_id, notes, added_by) values
      ('${M.mineOld}', '${CH}', '${OTHER}', 'something', null),
      ('${M.mineMid}', '${CH}', '${OTHER}', '', '${ME}'),
      ('${M.theirsDraft}', '${CH}', '${ME}', 'mine', '${OTHER}'),
      ('${M.elsewhere}', '${CH_OTHER}', '${ME}', 'elsewhere', null);
    insert into meeting_live_recordings (meeting_id, chapter_id, user_id, started_at, seen_at) values
      ('${M.mineNew}', '${CH}', '${OTHER}', ${at(0)}, ${at(0)}),
      ('${M.mineOld}', '${CH}', '${OTHER}', ${at(-1)}, ${at(-1)});
  `);

  const ASKED = [E.theirsDraft, E.posted, E.marked, E.open, E.elsewhere];
  const read = async (
    user,
    chapter,
    { asked = ASKED, limit = 50, notes = true } = {},
  ) =>
    (
      await db.query(
        `select public.activity_minutes_reads(
           $1, $2, $3::uuid[], $4,
           $5::timestamptz - interval '2 minutes', $6
         ) as r`,
        [chapter, user, asked, limit, NOW, notes],
      )
    ).rows[0].r;
  const names = (ids) =>
    ids
      .map((v) => LABEL[v] ?? v)
      .sort()
      .join(",");

  const all = await read(ME, CH);
  const capped = await read(ME, CH, { asked: [], limit: 2, notes: false });
  const other = await read(OTHER, CH);
  const signature =
    "public.activity_minutes_reads(uuid,uuid,uuid[],integer,timestamptz,boolean)";
  const roles = (
    await db.query(
      `select rolname from pg_roles where rolname in ('authenticated', 'service_role')`,
    )
  ).rows.map((r) => r.rolname);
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
      name: "with_minutes: the asked-about events with minutes, a draft or posted, whoever's, in the chapter",
      got: names(all.with_minutes),
      want: "posted,theirsDraft",
    },
    {
      name: "no_minutes: the asked-about events marked",
      got: names(all.no_minutes),
      want: "marked",
    },
    {
      name: "nothing asked about reads no marks and no minutes",
      got: `${capped.with_minutes.length}|${capped.no_minutes.length}`,
      want: "0|0",
    },
    {
      name: "drafts: the caller's own unposted minutes in the chapter, newest meeting first",
      got: all.drafts.map((r) => LABEL[r.id]).join(","),
      want: "mineNew,mineMid,mineLoose,mineOld",
    },
    {
      name: "drafts are capped at the limit",
      got: capped.drafts.map((r) => LABEL[r.id]).join(","),
      want: "mineNew,mineMid",
    },
    {
      name: "recorded: drafts with a recording that hasn't failed",
      got: names(all.recorded),
      want: "mineNew",
    },
    {
      name: "with_notes: drafts someone has written notes on",
      got: names(all.with_notes),
      want: "mineOld",
    },
    {
      name: "live_recorders: who records each draft, heard from since the cut",
      got: all.live_recorders
        .map((r) => `${LABEL[r.meeting_id]}:${r.user_id === OTHER}`)
        .join(","),
      want: "mineNew:true",
    },
    {
      name: "facts only on the drafts returned",
      got: `${names(capped.with_notes)}|${names(capped.live_recorders.map((r) => r.meeting_id))}`,
      want: "|mineNew",
    },
    {
      name: "notes: the caller's own rows in the chapter, only when asked",
      got: `${names(all.notes.map((r) => r.meeting_id))}|${capped.notes.length}`,
      want: "theirsDraft|0",
    },
    {
      name: "another member reads their own drafts and notes",
      got: `${names(other.drafts.map((r) => r.id))}|${names(other.notes.map((r) => r.meeting_id))}`,
      want: "theirsDraft|mineMid,mineOld",
    },
    {
      name: "a draft comes back with every column, as a table read gives it",
      got: Object.keys(all.drafts[0]).includes("content") ? "yes" : "no",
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
    `MISS  activity minutes reads\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
