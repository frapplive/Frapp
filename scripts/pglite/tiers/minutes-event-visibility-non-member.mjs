import { db, miss } from "../harness.mjs";

// ─── Documents' minutes follow the event's audience for a non-member (#7681) ─
//
// `documents_list_for` is reached from the API only through a faked
// repository (and `resources-pg-statements.spec.ts` checks its Way B copy as
// text), so this is where its event rule runs. What each check pins, and the
// edit it catches:
// - someone with no member row in the chapter sees the minutes of an event
//   that invites everyone, and not those of an event that limits its
//   audience, even one that only excludes a role they can't hold (the old
//   rule read them as holding no role, so an exclude-only event showed);
// - a member who holds none of the excluded roles still sees both, so the
//   change reached no further than non-members.
try {
  const CH = "e1e1e1e1-0000-4000-8000-000000007681";
  const MEMBER = "e2e2e2e2-0000-4000-8000-00000000000a";
  const OUTSIDER = "e2e2e2e2-0000-4000-8000-00000000000b";
  const ROLE = "e4e4e4e4-0000-4000-8000-000000000001";
  const EV_LIMITED = "e3e3e3e3-0000-4000-8000-000000000001";
  const EV_OPEN = "e3e3e3e3-0000-4000-8000-000000000002";
  const MT_LIMITED = "e5e5e5e5-0000-4000-8000-000000000001";
  const MT_OPEN = "e5e5e5e5-0000-4000-8000-000000000002";
  await db.exec(`
    insert into chapters (id, name, university) values
      ('${CH}', 'Minutes visibility', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${MEMBER}', gen_random_uuid(), 'minutes-vis-member@example.com', 'M'),
      ('${OUTSIDER}', gen_random_uuid(), 'minutes-vis-out@example.com', 'O');
    insert into members (user_id, chapter_id) values ('${MEMBER}', '${CH}');
    insert into events (id, chapter_id, name, start_time, end_time, excluded_role_ids) values
      ('${EV_LIMITED}', '${CH}', 'Limited', now(), now() + interval '1 hour', array['${ROLE}']::uuid[]),
      ('${EV_OPEN}', '${CH}', 'Open', now(), now() + interval '1 hour', null);
    insert into meetings (id, chapter_id, event_id, event_name, event_start_time, meeting_type, status, created_by, posted_at) values
      ('${MT_LIMITED}', '${CH}', '${EV_LIMITED}', 'Limited', now(), 'chapter', 'posted', '${MEMBER}', now()),
      ('${MT_OPEN}', '${CH}', '${EV_OPEN}', 'Open', now(), 'chapter', 'posted', '${MEMBER}', now());
    insert into chapter_documents (chapter_id, title, meeting_id) values
      ('${CH}', 'Limited minutes', '${MT_LIMITED}'),
      ('${CH}', 'Open minutes', '${MT_OPEN}');
  `);

  const titlesFor = async (userId) =>
    (
      await db.query(
        `select coalesce(json_agg(d -> 'row' ->> 'title' order by d -> 'row' ->> 'title'), '[]'::json) as titles
           from json_array_elements(
             public.documents_list_for('${CH}', '${userId}', false, null, null, true) -> 'documents'
           ) d`,
      )
    ).rows[0].titles;

  const checks = [
    [
      JSON.stringify(await titlesFor(OUTSIDER)) ===
        JSON.stringify(["Open minutes"]),
      "a non-member sees an open event's minutes and not those of an event that limits its audience",
    ],
    [
      JSON.stringify(await titlesFor(MEMBER)) ===
        JSON.stringify(["Limited minutes", "Open minutes"]),
      "a member outside the excluded role still sees both",
    ],
  ];

  console.log(
    "\n=== Minutes follow the event's audience for a non-member (#7681) ===",
  );
  for (const [ok, name] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name} (#7681)`);
    }
  }

  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id in ('${MEMBER}', '${OUTSIDER}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  minutes follow the event's audience for a non-member (#7681)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
