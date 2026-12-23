import { db, miss, runOne } from "../harness.mjs";

// ─── Functional smoke: anonymize_user (FRA-40) ──────────────────────────────
//
// The account-deletion contract (spec/behavior/data-retention.md "Individual
// Account Deletion") is a *data* invariant — "history preserved, PII gone" —
// so shape assertions alone can't pin it. This tier seeds a user with
// preserved history (point transaction, chat messages, task card) plus
// current-state rows (membership, settings, push token), runs the RPC twice
// (the second call proves idempotent retry), asserts the tombstone contract,
// and rolls the whole thing back so the validated schema stays untouched.

console.log("\n=== Functional smoke: anonymize_user ===");
{
  const U = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"; // doomed user
  const C = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"; // chapter
  const CH = "cccccccc-cccc-cccc-cccc-cccccccccccc"; // channel
  const CARD = "dddddddd-dddd-dddd-dddd-dddddddddddd"; // task-card message
  const EVCARD = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee"; // event-card message
  const PCARD = "ffffffff-ffff-ffff-ffff-ffffffffffff"; // punctuation-name card
  const LATECARD = "99999999-9999-9999-9999-999999999999"; // card racing the scrub
  const OTHER = "77777777-7777-7777-7777-777777777777"; // the other member in a block pair
  const C2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2"; // a second chapter
  const INVITE_OWN = "12121212-1212-1212-1212-121212121201"; // sent to the doomed user
  const INVITE_JOINED = "12121212-1212-1212-1212-121212121202"; // they joined with it
  const INVITE_THEIRS = "12121212-1212-1212-1212-121212121203"; // they sent it to someone else
  const SCHOOL = "13131313-1313-1313-1313-131313131300";
  const PNM = "13131313-1313-1313-1313-131313131301"; // their recruitment record
  const PNM_OLD = "13131313-1313-1313-1313-131313131302"; // merged into it
  const PNM_OTHER = "13131313-1313-1313-1313-131313131303"; // somebody else's
  const LONE = "13131313-1313-1313-1313-131313131304"; // a form with no school behind it
  const CAND = "88888888-8888-8888-8888-888888888888"; // rush candidate the doomed user voted on

  // ─── change-ping tables stay writable without a `realtime` schema ──────────
  //
  // 20260816140000 (#867) puts AFTER-ROW triggers on notifications / events /
  // event_attendance that call `realtime.send()`. plpgsql resolves that at RUN
  // time, not CREATE time, so a migration referencing a schema this substrate
  // does not have applies perfectly and then makes three core tables
  // unwritable on the first insert — an AFTER trigger raising unwinds the
  // caller's statement, `return null` notwithstanding.
  //
  // This tier exists because nothing else here writes to those three tables:
  // every assertion above stayed green while inserts into them were broken,
  // which is precisely how the defect reached review. Keep at least one write
  // per ping table here.
  // A swallowed ping-trigger failure must still be observable (#978) — each
  // trigger's exception handler now `raise warning`s with SQLERRM before
  // swallowing (labeled "ping trigger failed", not "realtime.send failed":
  // the handler also wraps the `changed` scan above the send call). PGlite
  // has no `realtime` schema, so every insert below already exercises the
  // swallow; capture the notices this exec produces and assert exactly one
  // WARNING per ping table rather than only that the writes survived.
  try {
    const notices = [];
    await db.exec(
      `
      begin;
      insert into chapters (id, name, university)
        values ('11111111-1111-1111-1111-111111111111', 'Ping', 'RPI');
      insert into users (id, supabase_auth_id, email, display_name)
        values ('22222222-2222-2222-2222-222222222222', gen_random_uuid(), 'ping@example.com', 'Ping');
      insert into notifications (chapter_id, user_id, title, body)
        values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 't', 'b');
      insert into events (id, chapter_id, name, start_time, end_time)
        values ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111',
                'probe', now(), now() + interval '1 hour');
      insert into event_attendance (event_id, user_id, status)
        values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'PRESENT');
      commit;
    `,
      { onNotice: (n) => notices.push(n) },
    );
    console.log(
      "OK    change-ping tables accept writes with no `realtime` schema",
    );

    const warnings = notices.filter((n) => n.severity === "WARNING");
    const pingTables = ["notifications", "events", "event_attendance"];
    // Exact count, not merely "at least one": each table's trigger fires
    // once for this transaction (one INSERT each), so a table reporting
    // zero or more than one WARNING is itself a regression worth catching
    // — e.g. a future migration accidentally double-registering a trigger.
    const counts = Object.fromEntries(
      pingTables.map((t) => [
        t,
        warnings.filter((n) =>
          new RegExp(`ping trigger failed for ${t}\\b`).test(n.message ?? ""),
        ).length,
      ]),
    );
    const wrongCount = pingTables.filter((t) => counts[t] !== 1);
    if (wrongCount.length === 0) {
      console.log(
        "OK    each swallowed realtime.send failure raised exactly one observable WARNING",
      );
    } else {
      miss();
      console.log(
        `ERR   each swallowed realtime.send failure raised exactly one observable WARNING\n        ↳ wrong count for: ${wrongCount.map((t) => `${t}=${counts[t]}`).join(", ")} (got ${warnings.length} warning(s) total: ${JSON.stringify(warnings.map((n) => n.message))})`,
      );
    }
  } catch (e) {
    miss();
    console.log(
      `ERR   change-ping tables accept writes with no \`realtime\` schema\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
    );
  }

  let seeded = false;
  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email, display_name, bio, avatar_url, graduation_year, current_city, phone,
                         birthday_month, birthday_day, birthday_year, birthday_visibility)
      values ('${U}', gen_random_uuid(), 'doomed@example.com', 'Doomed User', 'bio', 'chapters/${C}/profiles/${U}/a.png', 2027, 'Troy', '(518) 555-0142',
              3, 4, 2004, 'chapter');
      insert into chapters (id, name, university) values ('${C}', 'Smoke', 'RPI');
      insert into members (user_id, chapter_id) values ('${U}', '${C}');
      insert into birthday_posts (chapter_id, user_id, local_date) values ('${C}', '${U}', '2026-03-04');
      insert into activity_recap_pushes (chapter_id, user_id, week_first_day) values ('${C}', '${U}', '2026-11-08');
      insert into point_transactions (chapter_id, user_id, amount, category, description)
      values ('${C}', '${U}', 5, 'SERVICE', 'helped');
      insert into chat_channels (id, chapter_id, name, type) values ('${CH}', '${C}', 'general', 'PUBLIC');
      insert into chat_messages (channel_id, sender_id, content) values ('${CH}', '${U}', 'hi, Doomed User here');
      insert into chat_messages (id, channel_id, sender_id, content, kind, payload)
      values ('${CARD}', '${CH}', '${U}',
              'Assigned "T" to Doomed User (due tomorrow) cc Doomed Userling', 'task',
              '{"assigner_user_id":"someone-else","assigner_name":"Someone Else","assignee_user_id":"${U}","assignee_name":"Doomed User"}'::jsonb);
      insert into chat_messages (id, channel_id, sender_id, content, kind, payload)
      values ('${EVCARD}', '${CH}', '${U}',
              'Doomed User scheduled "BBQ" — Aug 9, 6:00 PM UTC', 'event',
              '{"event_id":"ev1","name":"BBQ"}'::jsonb);
      -- Punctuation-bounded snapshot: word boundaries can never match it, so
      -- the helper must fall back to exact-substring replacement.
      insert into chat_messages (id, channel_id, sender_id, content, kind, payload)
      values ('${PCARD}', '${CH}', '${U}',
              'Granted 5 points to (DU) Doomed: nice work', 'points',
              '{"actor_user_id":"someone-else","actor_name":"Someone Else","recipient_user_id":"${U}","recipient_name":"(DU) Doomed"}'::jsonb);
      insert into user_settings (user_id) values ('${U}');
      insert into push_tokens (user_id, token) values ('${U}', 'ExponentPushToken[smoke]');
      -- #2257 safety state. The asymmetry below is the property under test:
      -- the doomed user's OWN block goes, the block another member placed
      -- AGAINST them stays (purging it would let a reported member clear every
      -- block standing against him by deleting his account), and the report
      -- they filed stays because it is moderation history. Plus #494's rush
      -- ballot, whose purge line this same migration adds.
      insert into users (id, supabase_auth_id, email, display_name)
      values ('${OTHER}', gen_random_uuid(), 'other@example.com', 'Other Member');
      -- #6443: both accounts on the new Frapp preview allowlist, switched on.
      insert into new_frapp_preview (user_id, switched_on)
      values ('${U}', true), ('${OTHER}', true);
      insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id)
      values ('${C}', '${U}', '${OTHER}'), ('${C}', '${OTHER}', '${U}');
      insert into chat_message_reports (chapter_id, message_id, reporter_user_id, reason, reported_content)
      values ('${C}', '${CARD}', '${U}', 'harassment',
              'Assigned "T" to Doomed User (due tomorrow) cc Doomed Userling');
      -- The other direction, which is the one carrying the abuse vector: a
      -- report filed BY someone else ABOUT the departing member. A symmetric
      -- "purge everything about them" would wipe the moderation queue about a
      -- member who is deleting his account to escape it.
      insert into chat_message_reports (chapter_id, message_id, reporter_user_id, reported_sender_id, reason)
      values ('${C}', '${EVCARD}', '${OTHER}', '${U}', 'spam');
      insert into rush_candidates (id, chapter_id, display_name, created_by)
      values ('${CAND}', '${C}', 'Prospect', '${OTHER}');
      insert into rush_candidate_votes (candidate_id, chapter_id, voter_id)
      values ('${CAND}', '${C}', '${U}');
      -- #2877: the member's own sidebar arrangement.
      insert into chat_sidebar_preferences (user_id, chapter_id, hide_muted, collapsed_sections)
      values ('${U}', '${C}', true, array['direct']);
      insert into chat_sidebar_pins (user_id, chapter_id, channel_id)
      values ('${U}', '${C}', '${CH}');
      -- #3785: a thread the member follows, on the event card's thread.
      insert into chat_thread_follows (thread_root_id, user_id, channel_id)
      values ('${EVCARD}', '${U}', '${CH}');
      -- #4186: an Important message the member has seen.
      insert into chat_message_important_seen (user_id, message_id, chapter_id)
      values ('${U}', '${EVCARD}', '${C}');
      -- #4308: the member's answers on the AI sheet, a Yes on an older
      -- version and a No on the current one, and someone else's Yes.
      insert into user_ai_consents (user_id, sheet_version, accepted)
      values ('${U}', 1, true), ('${U}', 2, false), ('${OTHER}', 1, true);
      -- #4309: two waiting suggestions in this chapter's channel, one quoting
      -- the member and one quoting someone else.
      insert into ai_suggestions (chapter_id, batch_id, ordinal, kind, source_type,
                                  source_id, payload, quote, quote_author_id,
                                  required_permission, expires_at)
      values ('${C}', gen_random_uuid(), 0, 'task', 'channel', '${CH}',
              '{"title":"Book the venue"}', 'hi, Doomed User here', '${U}',
              'tasks:manage', now() + interval '14 days'),
             ('${C}', gen_random_uuid(), 0, 'task', 'channel', '${CH}',
              '{"title":"Order shirts"}', 'order the shirts', '${OTHER}',
              'tasks:manage', now() + interval '14 days');
      -- #8769: invites to the member's own address, one they joined with that
      -- went to another address, and someone else's; and two connections.
      insert into invites (id, token, chapter_id, role, expires_at, created_by, email)
      values ('${INVITE_OWN}', 'own', '${C}', 'member', now() + interval '1 day', '${OTHER}', 'Doomed@Example.com'),
             ('${INVITE_JOINED}', 'joined', '${C}', 'member', now() + interval '1 day', '${OTHER}', 'other-address@example.com'),
             ('${INVITE_THEIRS}', 'theirs', '${C}', 'member', now() + interval '1 day', '${U}', 'friend@example.com');
      update members set joined_via_invite_id = '${INVITE_JOINED}' where user_id = '${U}';
      insert into chapters (id, name, university) values ('${C2}', 'Smoke 2', 'RPI');
      insert into discord_connections (chapter_id, guild_id, guild_name, connected_by, connected_discord_username, connected_discord_user_id)
      values ('${C}', '1', 'Ours', '${U}', 'doomed.discord', '111'),
             ('${C2}', '2', 'Theirs', '${OTHER}', 'other.discord', '222');
      -- #8769: the member was once a recruit. Their record (with an older one
      -- merged into it) and a form at a chapter with no school, each with a
      -- card; one card a member typed; one whose record is long gone; and
      -- somebody else's.
      insert into schools (id, name, short_name, status) values ('${SCHOOL}', 'Smoke School', 'SS', 'verified');
      insert into pnms (id, school_id, school_email, first_name, last_name, created_via, user_id, merged_into_id)
      values ('${PNM}', '${SCHOOL}', 'doomed@smoke.edu', 'Doomed', 'User', 'interest_form', '${U}', null),
             ('${PNM_OLD}', '${SCHOOL}', 'du@smoke.edu', 'Doomed', 'User', 'interest_form', null, '${PNM}'),
             ('${PNM_OTHER}', '${SCHOOL}', 'other@smoke.edu', 'Other', 'Recruit', 'interest_form', null, null);
      insert into rush_candidates (id, chapter_id, display_name, origin, pnm_id, user_id, created_by)
      values ('${PNM}', '${C}', 'Doomed User', 'pnm', '${PNM}', null, null),
             ('${PNM_OLD}', '${C}', 'Doomed U', 'pnm', '${PNM_OLD}', null, null),
             ('${PNM_OTHER}', '${C}', 'Other Recruit', 'pnm', '${PNM_OTHER}', null, null),
             (gen_random_uuid(), '${C2}', 'Typed Name', 'manual', '${PNM}', null, '${OTHER}'),
             (gen_random_uuid(), '${C2}', 'Doomed Joined', 'pnm', null, '${U}', null),
             ('${LONE}', '${C2}', 'Doomed Lone', 'pnm', null, null, null);
      insert into chapter_interest_forms (id, chapter_id, slug) values ('${LONE}', '${C2}', 'smokeform');
      insert into interest_form_submissions (form_id, chapter_id, pnm_id, candidate_id, email, first_name, last_name, consent_version, consent_boxes)
      values ('${LONE}', '${C2}', null, '${LONE}', 'doomed@example.com', 'Doomed', 'User', '1', '{agree_18}'),
             ('${LONE}', '${C2}', '${PNM_OTHER}', '${PNM_OTHER}', 'other@smoke.edu', 'Other', 'Recruit', '1', '{agree_18}');
      -- Rename before deletion: the content rewrite must key on the card's own
      -- payload snapshot ('Doomed User'), not the live display name.
      update users set display_name = 'D' where id = '${U}';
      select anonymize_user('${U}');
      -- Simulate the retry window: the tombstone gets PII written back onto it
      -- (PATCH /users/me is possible while the auth account still exists). The
      -- second call must RE-scrub the users row — no tombstone early-return —
      -- while skipping the card scan (retries stay cheap).
      update users set display_name = 'Sneaky Comeback', bio = 'still here' where id = '${U}';
      select anonymize_user('${U}');
      -- Simulate a card writer that raced the first scrub: its snapshot lands
      -- after the one gated card scan. The convergence call (rescan=true) must
      -- repair it.
      insert into chat_messages (id, channel_id, sender_id, content, kind, payload)
      values ('${LATECARD}', '${CH}', '${U}',
              'Assigned "Z" to Doomed User (due later)', 'task',
              '{"assigner_user_id":"someone-else","assigner_name":"Someone Else","assignee_user_id":"${U}","assignee_name":"Doomed User"}'::jsonb);
      select anonymize_user('${U}', true);
    `);
    seeded = true;
  } catch (e) {
    miss();
    console.log(
      `ERR   anonymize_user functional seed\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
    );
  }

  if (seeded) {
    const FUNCTIONAL = [
      {
        name: "users row tombstoned in place, re-scrubbed on retry (PII re-added in the window is gone)",
        sql: `select display_name, email, bio, avatar_url, graduation_year, current_city, phone,
                     birthday_month, birthday_day, birthday_year, birthday_visibility,
                     (deleted_at is not null) as tombstoned
                from users where id = '${U}'`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].display_name === "Deleted User" &&
          rows[0].email === `deleted+${U}@anonymized.invalid` &&
          rows[0].bio === null &&
          rows[0].avatar_url === null &&
          rows[0].graduation_year === null &&
          rows[0].current_city === null &&
          rows[0].phone === null &&
          // The birthday (#4959), cleared by `users_clear_birthday_on_tombstone`.
          rows[0].birthday_month === null &&
          rows[0].birthday_day === null &&
          rows[0].birthday_year === null &&
          rows[0].birthday_visibility === "nobody" &&
          rows[0].tombstoned === true,
      },
      {
        name: "history preserved: point transaction + chat messages keep their user FKs",
        sql: `select (select count(*)::int from point_transactions where user_id = '${U}') as points,
                     (select count(*)::int from chat_messages where sender_id = '${U}') as messages`,
        ok: (rows) =>
          rows.length === 1 && rows[0].points === 1 && rows[0].messages === 5,
      },
      {
        name: "current-state purged: membership, settings, push token, birthday post and recap push claims",
        sql: `select (select count(*)::int from members where user_id = '${U}')
                   + (select count(*)::int from birthday_posts where user_id = '${U}')
                   + (select count(*)::int from activity_recap_pushes where user_id = '${U}')
                   + (select count(*)::int from user_settings where user_id = '${U}')
                   + (select count(*)::int from push_tokens where user_id = '${U}') as leftovers`,
        ok: (rows) => rows.length === 1 && rows[0].leftovers === 0,
      },
      {
        // #2257. The delete block has been hand-copied forward twice
        // (20260803140000 -> 20260902160000 -> 20260915210100) and each
        // omission so far was caught only by a human diffing the body. These
        // two assertions are the regression guard for the safety-relevant
        // half, in BOTH directions: a future copy that drops the purge fails
        // the first, and one that over-purges -- deleting blocks against the
        // departing member, or their reports -- fails the second.
        name: "current-state purged: own block list, rush ballots",
        sql: `select (select count(*)::int from chat_member_blocks where blocker_user_id = '${U}')
                   + (select count(*)::int from rush_candidate_votes where voter_id = '${U}') as leftovers`,
        ok: (rows) => rows.length === 1 && rows[0].leftovers === 0,
      },
      {
        // #2877. The fourth hand copy of the delete block
        // (20260929213000); a copy that drops either line fails here.
        name: "current-state purged: sidebar preferences, sidebar pins",
        sql: `select (select count(*)::int from chat_sidebar_preferences where user_id = '${U}')
                   + (select count(*)::int from chat_sidebar_pins where user_id = '${U}') as leftovers`,
        ok: (rows) => rows.length === 1 && rows[0].leftovers === 0,
      },
      {
        // #8769. `users_clear_contact_copies`, in both directions: the rows
        // stay, and nobody else's address or name goes with them.
        name: "contact copies cleared: the member's address on invites and their connected Discord name and number, and only theirs",
        sql: `select (select json_object_agg(token, email order by token) from invites) as invites,
                     (select json_object_agg(guild_name, connected_discord_username || ' ' || connected_discord_user_id order by guild_name) from discord_connections) as discord`,
        ok: (rows) =>
          JSON.stringify(rows[0]?.invites) ===
            JSON.stringify({
              joined: null,
              own: null,
              theirs: "friend@example.com",
            }) &&
          JSON.stringify(rows[0]?.discord) ===
            JSON.stringify({ Ours: null, Theirs: "other.discord 222" }),
      },
      {
        // #8769, ifc-recruitment.md "Delete my recruitment information".
        name: "recruitment information deleted: their records and forms go, their cards close without a name they gave",
        sql: `select (select json_agg(school_email) from pnms where school_id = '${SCHOOL}') as records,
                     (select json_agg(email) from interest_form_submissions where form_id = '${LONE}') as forms,
                     (select json_agg(display_name || ':' || stage || ':' || coalesce(closed_reason, '') || ':' || (pnm_id is null)
                                      order by display_name)
                        from rush_candidates where id <> '${CAND}') as cards`,
        ok: (rows) =>
          JSON.stringify(rows[0]) ===
          JSON.stringify({
            records: ["other@smoke.edu"],
            forms: ["other@smoke.edu"],
            cards: [
              "Other Recruit:new::false",
              "Typed Name:closed:deleted_info:true",
              ...Array(4).fill("Withdrawn prospect:closed:deleted_info:true"),
            ],
          }),
      },
      {
        // #3785. The fifth hand copy of the delete block (20261110220000).
        name: "current-state purged: thread follows",
        sql: `select count(*)::int as leftovers from chat_thread_follows where user_id = '${U}'`,
        ok: (rows) => rows.length === 1 && rows[0].leftovers === 0,
      },
      {
        // #4186. Its line in the delete block (20261111235900).
        name: "current-state purged: Important messages seen",
        sql: `select count(*)::int as leftovers from chat_message_important_seen where user_id = '${U}'`,
        ok: (rows) => rows.length === 1 && rows[0].leftovers === 0,
      },
      {
        // #4308. Its line in the delete block (20261112165040): deleting an
        // account counts as turning AI off, and only the member's rows go.
        name: "current-state purged: AI sheet answers, and only the member's",
        sql: `select (select count(*)::int from user_ai_consents where user_id = '${U}') as leftovers,
                     (select count(*)::int from user_ai_consents where user_id = '${OTHER}') as others`,
        ok: (rows) =>
          rows.length === 1 && rows[0].leftovers === 0 && rows[0].others === 1,
      },
      {
        // #4309. Its line in the same block (20261112165040): the member's
        // words leave waiting suggestions, which stay; others' quotes stay.
        name: "AI suggestions drop the member's quotes, and only theirs",
        sql: `select (select count(*)::int from ai_suggestions where quote_author_id = '${U}' or quote = 'hi, Doomed User here') as leftovers,
                     (select count(*)::int from ai_suggestions where quote_author_id = '${OTHER}' and quote is not null) as others,
                     (select count(*)::int from ai_suggestions where status = 'pending') as kept`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].leftovers === 0 &&
          rows[0].others === 1 &&
          rows[0].kept === 2,
      },
      {
        // Exact counts, not `>= 0`: an over-purge gives 0 and a spurious
        // duplicate gives 2, so both directions fail. reports_against is the
        // one that matters most -- it is the queue ABOUT the departing member,
        // which a symmetric purge would let him erase by leaving.
        name: "safety state RETAINED: blocks against them, reports they filed, reports about them",
        sql: `select (select count(*)::int from chat_member_blocks where blocked_user_id = '${U}') as blocked_by,
                     (select count(*)::int from chat_message_reports where reporter_user_id = '${U}') as reports,
                     (select count(*)::int from chat_message_reports where reported_sender_id = '${U}') as reports_against`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].blocked_by === 1 &&
          rows[0].reports === 1 &&
          rows[0].reports_against === 1,
      },
      {
        // #2257. reported_content is a second copy of chat_messages.content, so
        // the card scrub has to reach it too or a scrubbed display name
        // survives verbatim in a table nothing ever purges.
        name: "report evidence snapshot scrubbed alongside the card it copies",
        sql: `select reported_content from chat_message_reports where message_id = '${CARD}'`,
        // Exactly the string the sibling assertion above pins for
        // chat_messages.content, including the 'Doomed Userling' that word
        // boundaries must leave alone -- the snapshot has to track the message
        // it copies precisely, not merely stop saying 'Doomed User'.
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].reported_content ===
            'Assigned "T" to Deleted User (due tomorrow) cc Doomed Userling',
      },
      {
        name: "task card rewritten in payload AND content via payload snapshot (rename-proof, word-boundary safe)",
        sql: `select payload->>'assigner_name' as assigner, payload->>'assignee_name' as assignee,
                     content
                from chat_messages where id = '${CARD}'`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].assigner === "Someone Else" &&
          rows[0].assignee === "Deleted User" &&
          // 'Doomed Userling' must survive — word boundaries prevent the
          // substring collision the raw replace() had.
          rows[0].content ===
            'Assigned "T" to Deleted User (due tomorrow) cc Doomed Userling',
      },
      {
        name: "event card creator prefix rewritten in content (no payload name to rewrite)",
        sql: `select content, payload->>'name' as event_name
                from chat_messages where id = '${EVCARD}'`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].content ===
            'Deleted User scheduled "BBQ" — Aug 9, 6:00 PM UTC' &&
          rows[0].event_name === "BBQ",
      },
      {
        name: "punctuation-bounded snapshot rewritten via exact-substring fallback",
        sql: `select payload->>'recipient_name' as recipient, content
                from chat_messages where id = '${PCARD}'`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].recipient === "Deleted User" &&
          rows[0].content === "Granted 5 points to Deleted User: nice work",
      },
      {
        name: "card that raced the first scrub is repaired by the rescan (convergence) call",
        sql: `select payload->>'assignee_name' as assignee, content
                from chat_messages where id = '${LATECARD}'`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].assignee === "Deleted User" &&
          rows[0].content === 'Assigned "Z" to Deleted User (due later)',
      },
      {
        // #6443. The users row is tombstoned, never deleted, so the table's
        // ON DELETE CASCADE can't fire: the `users_drop_new_frapp_preview`
        // trigger alone takes a deleted account off the allowlist. Goes with
        // the table at the cutover sweep (#6440).
        name: "new Frapp preview allowlist: the deleted account's row is gone, another account's stays",
        sql: `select user_id::text as user_id, switched_on from new_frapp_preview
               where user_id in ('${U}', '${OTHER}')`,
        ok: (rows) =>
          rows.length === 1 &&
          rows[0].user_id === OTHER &&
          rows[0].switched_on === true,
      },
      {
        name: "member-typed free text is NOT rewritten (only system-generated cards)",
        sql: `select content from chat_messages
               where sender_id = '${U}' and kind = 'text'`,
        ok: (rows) =>
          rows.length === 1 && rows[0].content === "hi, Doomed User here",
      },
    ];
    for (const lm of FUNCTIONAL) await runOne(lm);
  }

  await db.exec("rollback;");
}
