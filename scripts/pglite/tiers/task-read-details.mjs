import { db, miss } from "../harness.mjs";

// ─── A task read's details in one call (#5746) ───────────────────────────────
//
// `task_read_details` is called only through a faked repository in the Jest
// suites, so this is the one place CI runs its rules. What each scenario pins,
// and the edit it catches:
// - every key reads only the chapter's rows for the tasks asked about: a task
//   id from another chapter reads nothing;
// - subtasks by position, photos reference first;
// - `extensions` is the newest request on each task, one per task;
// - `copy_states` is every copy of the tasks' groups, in a few columns;
// - `claimed_from` maps a task to the open task it was claimed from;
// - `names` holds the live names of what a task follows and where a group
//   went, and none for a deleted one;
// - only the service role may run it, and it runs as its caller
//   (`security invoker`).
try {
  const CH = "e5e5e5e5-0000-4000-8000-000000005746";
  const CH_OTHER = "e5e5e5e5-0000-4000-8000-000000015746";
  const OFFICER = "e6e6e6e6-0000-4000-8000-00000000000a";
  const MEMBER = "e6e6e6e6-0000-4000-8000-00000000000b";
  const id = (n) => `e7e7e7e7-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const T = {
    solo: id(1),
    weekly: id(2),
    copyA: id(3),
    copyB: id(4),
    elsewhere: id(5),
  };
  const ROLE = id(11);
  const ROLE_GONE = id(12);
  const TIER = id(13);
  const GROUP = id(14);
  const TASK_GROUP = id(21);
  const SERIES = id(22);
  const POSTING = id(23);
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Task details', 'U'), ('${CH_OTHER}', 'Task details other', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${OFFICER}', gen_random_uuid(), 'task-details-officer@example.com', 'Officer'),
      ('${MEMBER}', gen_random_uuid(), 'task-details-member@example.com', 'Member');
    insert into roles (id, chapter_id, name) values
      ('${ROLE}', '${CH}', 'Rush chair');
    insert into role_tiers (id, chapter_id, position, name) values
      ('${TIER}', '${CH}', 1, 'Exec board');
    insert into chapter_groups (id, chapter_id, kind, class_year, name) values
      ('${GROUP}', '${CH}', 'class_year', 2029, 'Class of 2029');
    insert into task_groups (id, chapter_id, created_by, audience, target_id, target_name) values
      ('${TASK_GROUP}', '${CH}', '${OFFICER}', 'role', '${ROLE_GONE}', 'Old committee');
    insert into task_series (id, chapter_id, created_by, title, assignee_id, recurrence_rule, first_due_date, next_due_date, latest_due_at) values
      ('${SERIES}', '${CH}', '${OFFICER}', 'Weekly', '${MEMBER}', 'FREQ=WEEKLY', '2026-12-01', '2026-12-08', '2026-12-01T00:00:00Z');
    insert into tasks (id, chapter_id, title, assignee_id, created_by, due_date, status, followed_by, series_id, group_id) values
      ('${T.solo}', '${CH}', 'Solo', '${MEMBER}', '${OFFICER}', '2026-12-01', 'TODO', 'tier:${TIER}', null, null),
      ('${T.weekly}', '${CH}', 'Weekly', '${MEMBER}', '${OFFICER}', '2026-12-01', 'TODO', 'group:${GROUP}', '${SERIES}', null),
      ('${T.copyA}', '${CH}', 'Copy', '${MEMBER}', '${OFFICER}', '2026-12-01', 'COMPLETED', 'role:${ROLE}', null, '${TASK_GROUP}'),
      ('${T.copyB}', '${CH}', 'Copy', '${OFFICER}', '${OFFICER}', '2026-12-01', 'TODO', null, null, '${TASK_GROUP}'),
      ('${T.elsewhere}', '${CH_OTHER}', 'Elsewhere', '${MEMBER}', '${OFFICER}', '2026-12-01', 'TODO', null, null, null);
    insert into task_subtasks (task_id, chapter_id, title, position) values
      ('${T.solo}', '${CH}', 'second', 1),
      ('${T.solo}', '${CH}', 'first', 0),
      ('${T.elsewhere}', '${CH_OTHER}', 'elsewhere', 0);
    insert into task_photos (task_id, chapter_id, kind, storage_path, position) values
      ('${T.solo}', '${CH}', 'proof', 'proof.jpg', 0),
      ('${T.solo}', '${CH}', 'reference', 'ref.jpg', 0);
    insert into task_extension_requests (chapter_id, task_id, requester_id, reason, from_due_date, to_due_date, status, decided_at, created_at) values
      ('${CH}', '${T.solo}', '${MEMBER}', 'older', '2026-12-01', '2026-12-02', 'declined', '2026-11-20T00:00:00Z', '2026-11-19T00:00:00Z'),
      ('${CH}', '${T.solo}', '${MEMBER}', 'newer', '2026-12-01', '2026-12-03', 'pending', null, '2026-11-21T00:00:00Z');
    insert into open_tasks (id, chapter_id, created_by, title, due_date, status, claimed_task_id) values
      ('${POSTING}', '${CH}', '${OFFICER}', 'Weekly', '2026-12-01', 'claimed', '${T.weekly}');
  `);

  const read = async (chapter, ids) =>
    (
      await db.query(`select public.task_read_details($1, $2::uuid[]) as r`, [
        chapter,
        ids,
      ])
    ).rows[0].r;
  const all = await read(CH, Object.values(T));
  const asOther = await read(CH_OTHER, [T.solo, T.weekly, T.copyA]);
  const signature = "public.task_read_details(uuid,uuid[])";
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
  const nameOf = new Map(all.names.map((r) => [r.id, r.name]));

  const SCENARIOS = [
    {
      name: "subtasks: the chapter's, by position, none from another chapter",
      got: all.subtasks.map((r) => r.title).join(","),
      want: "first,second",
    },
    {
      name: "photos: reference first, then proof",
      got: all.photos.map((r) => r.kind).join(","),
      want: "reference,proof",
    },
    {
      name: "extensions: the newest request on each task, one per task",
      got: all.extensions.map((r) => r.reason).join(","),
      want: "newer",
    },
    {
      name: "series: the series a task repeats in",
      got: all.series.map((r) => r.id).join(","),
      want: SERIES,
    },
    {
      name: "groups and copy_states: the group and every copy, in a few columns",
      got: `${all.groups.map((r) => r.id).join(",")}|${all.copy_states
        .map((r) => `${r.id === T.copyA ? "A" : "B"}:${r.status}`)
        .join(",")}|${Object.keys(all.copy_states[0]).sort().join(",")}`,
      want: `${TASK_GROUP}|A:COMPLETED,B:TODO|assignee_id,due_at,due_date,group_id,id,points_awarded,status`,
    },
    {
      name: "claimed_from: the open task a task was claimed from",
      got: all.claimed_from
        .map((r) => `${r.claimed_task_id === T.weekly}:${r.id === POSTING}`)
        .join(","),
      want: "true:true",
    },
    {
      name: "names: what each task follows, live; none for a deleted group target",
      got: [TIER, GROUP, ROLE, ROLE_GONE]
        .map((k) => nameOf.get(k) ?? "-")
        .join(","),
      want: "Exec board,Class of 2029,Rush chair,-",
    },
    {
      name: "another chapter's id reads none of this chapter's tasks",
      got: Object.values(asOther)
        .map((v) => v.length)
        .join(","),
      want: "0,0,0,0,0,0,0,0",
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
    delete from users where id in ('${OFFICER}', '${MEMBER}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  task read details\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
