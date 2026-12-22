import { db, miss } from "../harness.mjs";

// ─── Account deletion covers every table that names a person ────────────────
//
// Deleting an account scrubs the `users` row and keeps it, so no foreign key to
// `users` ever cascades: a table added later keeps a deleted person's rows
// until someone thinks of it. This tier works out, from the schema the
// migrations left, every table that points at a person or holds a contact
// detail, and fails when one is neither removed by the deletion nor listed
// below with why it stays.
//
// "Removed" is read from the live functions: what `anonymize_user` and the
// `users.deleted_at` triggers delete, and what cascades from those rows. It
// reads that a delete exists, not that its `where` is right, so a table's own
// tier still proves the rows go (`anonymize-user.mjs`). It can't see details
// inside free text, jsonb or stored files.
//
// What deletion is meant to do: spec/behavior/data-retention.md.

// Tables whose rows stay, by the reason they do. Filled on 2026-12-22 from what
// deletion did that day: a reason says why the row is the chapter's, not that
// someone ruled on it.
const KEPT_TABLES = {
  "history, shown under 'Deleted User' (data-retention.md § What stays, on purpose)":
    [
      "chat_message_actions",
      "chat_messages",
      "event_attendance",
      "event_excuses",
      "financial_invoices",
      "message_reactions",
      "point_transactions",
      "poll_votes",
      "prediction_markets",
      "prediction_questions",
      "prediction_stakes",
      "rush_candidate_contacts",
      "rush_candidate_notes",
      "service_entries",
      "task_reminders",
      "tasks",
    ],
  "moderation and audit records, which a deletion must not clear": [
    "chapter_audit_log",
    "chat_message_reports",
    "council_pnm_access_log",
  ],
  "the chapter's or school's own record: it names who made, changed or decided it, by id only":
    [
      "ai_diagnostics_windows",
      "ai_suggestion_changes",
      "ai_suggestions",
      "backwork_resources",
      "chapter_ai_settings",
      "chapter_directory_requests",
      "chapter_documents",
      "chapter_drive_connections",
      "chapter_drive_links",
      "chapter_goals",
      "chapter_interest_forms",
      "chapters",
      "chat_message_links",
      "council_chapters",
      "discord_connections",
      "discord_imports",
      "event_agenda_suggestion_runs",
      "event_agenda_suggestions",
      "events",
      "invites",
      "meeting_action_item_messages",
      "meeting_action_item_tasks",
      "meeting_minutes_files",
      "meeting_next_agenda_items",
      "meeting_no_minutes",
      "meeting_templates",
      "meetings",
      "open_tasks",
      "photo_album_photos",
      "photo_albums",
      "rush_candidates",
      "school_chapters",
      "school_email_domains",
      "schools",
      "task_groups",
      "task_photos",
      "task_series",
    ],
  "ids and counts only: AI jobs and what they cost the chapter": [
    "ai_runs",
    "ai_usage_events",
  ],
  "the member's messages leave the chat index at the next hourly pass, not here":
    ["corpus_chunks", "corpus_search_rows", "corpus_sources"],
  "AccountDeletionService takes the member off the access lists before the scrub":
    ["chat_channels"],
  "short-lived: the row expires with the check-in, the recording or the sign-in it is for":
    [
      "discord_oauth_states",
      "event_check_in_screens",
      "meeting_live_recordings",
    ],
  "marked for disconnection, then deleted within three days (data-retention.md § What goes)":
    ["google_calendar_connections"],
  "goes with the person's `pnms` row": ["interest_form_submissions"],
  "the deploy walk's own two accounts, not a member's": [
    "deploy_walk_accounts",
  ],
};

// Contact details that stay in a table the deletion doesn't remove.
const OPEN = "left behind today; clearing or keeping it waits on #8769";
const KEPT_DETAILS = {
  "discord_connections.connected_discord_username": OPEN,
  "discord_oauth_states.pending_discord_username": OPEN,
  "google_calendar_connections.google_email":
    "goes with the row, within three days",
  "interest_form_submissions.email": "goes with the person's `pnms` row",
  "interest_form_submissions.first_name": "goes with the person's `pnms` row",
  "interest_form_submissions.last_name": "goes with the person's `pnms` row",
  "interest_form_submissions.phone": "goes with the person's `pnms` row",
  "interest_form_submissions.preferred_name":
    "goes with the person's `pnms` row",
  "interest_form_verifications.email":
    "a one-time code's address, with no account; swept after a day",
  "invites.email": OPEN,
  "rush_bid_confirmations.email": "goes when the bid is answered or expires",
  "rush_candidates.display_name": OPEN,
  "waitlist_signups.email":
    "left on the marketing site, with nothing tying it to an account",
};

// Columns of the `users` row that the scrub leaves as they were.
const KEPT_ON_USERS = {
  id: "the history rows point at it",
  supabase_auth_id: "a retry needs it to delete the Auth account",
  created_at: "bookkeeping",
  updated_at: "bookkeeping",
  legal_accepted_at: "the record that the terms were accepted",
  legal_policy_version: "the record that the terms were accepted",
  whats_new_seen_version: "an app version, nothing personal",
  front_door_seen_at: "bookkeeping",
  name_confirmed_at: "bookkeeping",
};

const { rows: columns } = await db.query(`
  select c.relname as tbl, a.attname as col, format_type(a.atttypid, a.atttypmod) as type
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p') and not c.relispartition
     and a.attnum > 0 and not a.attisdropped
   order by 1, 2`);

const { rows: keys } = await db.query(`
  select k.conrelid::regclass::text as tbl, k.confrelid::regclass::text as parent,
         k.confdeltype = 'c' as cascades,
         (select bool_and(a.attnotnull) from pg_attribute a
           where a.attrelid = k.conrelid and a.attnum = any (k.conkey)) as required
    from pg_constraint k
   where k.contype = 'f' and k.connamespace = 'public'::regnamespace`);

const { rows: functions } = await db.query(`
  select p.proname as name, p.prosrc as body,
         p.proname = 'anonymize_user' or exists (
           select 1 from pg_trigger t
            where t.tgfoid = p.oid and t.tgrelid = 'public.users'::regclass and not t.tgisinternal
              and (pg_get_triggerdef(t.oid) || p.prosrc) ~ 'deleted_at') as runs
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'`);

// The deletion's own SQL, comments out: the entry points and every function
// they call, to any depth.
const bodyOf = new Map(
  functions.map((f) => [f.name, f.body.replace(/--.*/g, "")]),
);
const called = new Set(functions.filter((f) => f.runs).map((f) => f.name));
for (const name of called) {
  for (const [, callee] of bodyOf.get(name).matchAll(/\b([a-z_0-9]+)\s*\(/g)) {
    if (bodyOf.has(callee)) called.add(callee);
  }
}
const deletionSql = [...called].map((name) => bodyOf.get(name)).join(";\n");

// `auth.sessions` goes with the Auth account, which AccountDeletionService
// deletes last.
const removed = new Set([
  "auth.sessions",
  ...[
    ...deletionSql.matchAll(
      /\bdelete\s+from\s+(?:only\s+)?(?:public\.)?([a-z_0-9]+)/gi,
    ),
  ].map((m) => m[1]),
]);
for (const parent of removed) {
  for (const key of keys) {
    if (key.parent === parent && key.cascades && key.required)
      removed.add(key.tbl);
  }
}
const clears = (tbl, col) =>
  [
    ...deletionSql.matchAll(/\bupdate\s+(?:public\.)?([a-z_0-9]+)\b([^;]*)/gi),
  ].some(
    ([, name, rest]) =>
      name === tbl && new RegExp(`\\b${col}\\s*=\\s*null`, "i").test(rest),
  );

const PERSON_ID = /(^|_)(user|member|author|sender)_ids?$/;
const DETAIL =
  /(^|_)(email|phone|username|(first|last|preferred|display|author|device)_name)$/;

const linked = new Set(
  keys.filter((k) => k.parent === "users").map((k) => k.tbl),
);
for (const c of columns) {
  if (/^uuid(\[\])?$/.test(c.type) && PERSON_ID.test(c.col)) linked.add(c.tbl);
}
linked.delete("users");

const staying = [...linked].filter((tbl) => !removed.has(tbl));
const detailsStaying = columns
  .filter((c) => /^(text|character)/.test(c.type) && DETAIL.test(c.col))
  .filter(
    (c) => c.tbl !== "users" && !removed.has(c.tbl) && !clears(c.tbl, c.col),
  )
  .map((c) => `${c.tbl}.${c.col}`);

/** Fail on anything found but not listed, and on anything listed but not found. */
function matches(name, found, listed, fix) {
  const missing = found.filter((x) => !listed.includes(x)).sort();
  const stale = listed.filter((x) => !found.includes(x)).sort();
  if (missing.length === 0 && stale.length === 0) {
    console.log(`OK    ${name} (${found.length} stay, each with a reason)`);
    return;
  }
  miss();
  console.log(`MISS  ${name}`);
  if (missing.length > 0)
    console.log(
      `        ↳ not covered: ${missing.join(", ")}\n          ${fix}`,
    );
  if (stale.length > 0) {
    console.log(
      `        ↳ listed as staying, but gone or removed by the deletion: ${stale.join(", ")}\n          Take it off the list in this tier.`,
    );
  }
}

console.log(
  "\n=== Account deletion covers every table that names a person ===",
);

matches(
  "every table that points at a person is removed with the account or says why it stays",
  staying,
  Object.values(KEPT_TABLES).flat(),
  "Delete the person's rows in a trigger on `users.deleted_at` (as `users_drop_member_app_seen` does), or add the table to KEPT_TABLES here with why it stays.",
);
matches(
  "every contact detail outside `users` is cleared with the account or says why it stays",
  detailsStaying,
  Object.keys(KEPT_DETAILS),
  "Set the column to null in a trigger on `users.deleted_at`, or add it to KEPT_DETAILS here with why it stays.",
);

// The `users` row itself: fill every column, scrub it, and see what is left.
const U = "ad1e7e00-0000-4000-8000-000000000001";
const readUser = async () =>
  (await db.query(`select to_jsonb(u) as row from users u where id = '${U}'`))
    .rows[0].row;
try {
  await db.exec(`
    begin;
    insert into chapters (id, name, university)
      values ('ad1e7e00-0000-4000-8000-000000000002', 'Coverage', 'RPI');
    insert into users (id, supabase_auth_id, email, display_name, first_name, last_name, avatar_url,
                       bio, graduation_year, current_city, current_company, major, pronouns, phone,
                       birthday_month, birthday_day, birthday_year, birthday_visibility,
                       active_chapter_id, legal_accepted_at, legal_policy_version,
                       whats_new_seen_version, front_door_seen_at, name_confirmed_at)
      values ('${U}', gen_random_uuid(), 'coverage@example.com', 'Cover Age', 'Cover', 'Age', 'a.jpg',
              'bio', 2027, 'Troy', 'Acme', 'Physics', 'they/them', '+15185550100',
              3, 4, 2005, 'chapter',
              'ad1e7e00-0000-4000-8000-000000000002', now(), '1', '0.1.0', now(), now());
  `);
  const before = await readUser();
  await db.query(`select anonymize_user('${U}')`);
  const after = await readUser();
  const empty = Object.keys(before).filter(
    (col) => before[col] === null && col !== "deleted_at",
  );
  if (empty.length > 0) {
    miss();
    console.log(
      `MISS  the users row under test has every column filled\n        ↳ give it a value in this tier's insert: ${empty.join(", ")}`,
    );
  }
  matches(
    "every column of the `users` row is scrubbed or says why it stays",
    Object.keys(before).filter(
      (col) =>
        before[col] !== null &&
        JSON.stringify(before[col]) === JSON.stringify(after[col]),
    ),
    Object.keys(KEPT_ON_USERS),
    "Clear it where the scrub runs (as `users_clear_birthday_on_tombstone` does), or add it to KEPT_ON_USERS here with why it stays.",
  );
} catch (e) {
  miss();
  console.log(
    `ERR   scrubbing a filled users row\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
} finally {
  await db.exec("rollback");
}
