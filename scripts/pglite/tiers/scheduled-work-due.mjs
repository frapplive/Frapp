import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: scheduled_work_due names each every-minute job with work due (#6061) ===",
);
{
  // `scheduled_work_due` (20261207034842) copies each every-minute job's own
  // read or claim, and the API skips a job whose name it leaves out. A check
  // that matches too little leaves that job's work waiting for good; one that
  // matches too much only costs the read it was meant to save. The tier
  // empties the tables it reads, inside its transaction, so rows other tiers
  // left behind can't answer for it, and each case is undone before the next.
  const NOW = "2091-03-04 12:00:00+00";
  const CHAPTER = "a6061000-0000-4000-8000-00000000000c";
  const USER = "a6061000-0000-4000-8000-0000000000a1";
  const MEMBER = "a6061000-0000-4000-8000-0000000000d1";
  const CHANNEL = "a6061000-0000-4000-8000-0000000000f1";
  const MESSAGE = "a6061000-0000-4000-8000-000000000011";
  const MEETING = "a6061000-0000-4000-8000-000000000021";
  const DOCUMENT = "a6061000-0000-4000-8000-000000000031";
  const FINGERPRINT = "model.1536.p2";
  const at = (offset) => `(timestamptz '${NOW}' + interval '${offset}')`;

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  // The API's inputs (ScheduledWorkProbe): the link title window is 30 days
  // and a failed read waits an hour; sign-ins are kept a day.
  const due = async () =>
    (
      await db.query(
        `select public.scheduled_work_due(
           timestamptz '${NOW}', ${at("-30 days")}, ${at("-1 hour")}, ${at("-1 day")}, '${FINGERPRINT}'
         ) as due`,
      )
    ).rows[0].due;
  // The five jobs that claim through a SQL function: each one runs beside
  // the check on every case, so a claim that would take a row the check
  // leaves out (the probe then skips the job, and the row waits for good)
  // fails here, whichever case seeded it.
  const CLAIMS = [
    [
      "google_calendar",
      `select count(*)::int as n from public.claim_google_calendar_syncs(timestamptz '${NOW}', 100, 60)`,
    ],
    [
      "google_drive_folders",
      `select count(*)::int as n from public.claim_chapter_drive_syncs(timestamptz '${NOW}', 100, 60)`,
    ],
    [
      "google_drive_access",
      `select count(*)::int as n from public.claim_chapter_drive_access(timestamptz '${NOW}', 100, 60)`,
    ],
    [
      "google_drive_links",
      `select count(*)::int as n from public.claim_chapter_drive_links(timestamptz '${NOW}', 100, 60)`,
    ],
    [
      "corpus_index",
      `select count(*)::int as n from public.claim_corpus_sources('${FINGERPRINT}', timestamptz '${NOW}', 100)`,
    ],
  ];
  // Run `sql`, read the check, then each claim (they write, so after the
  // check), and undo it all, so each case starts empty.
  const dueWith = async (sql) => {
    await db.exec("savepoint c;");
    try {
      await db.exec(sql);
      const answer = await due();
      const claimed = [];
      for (const [key, claim] of CLAIMS) {
        if ((await db.query(claim)).rows[0].n > 0) claimed.push(key);
      }
      return { answer, claimed };
    } finally {
      await db.exec("rollback to savepoint c;");
    }
  };

  const link = (cols = "", vals = "") =>
    `insert into chat_message_links (chapter_id, channel_id, message_id, url, host, posted_at${cols})
       values ('${CHAPTER}', '${CHANNEL}', '${MESSAGE}', 'https://example.test/a', 'example.test', ${at("-1 day")}${vals});`;
  const calendar = (status, dueAt, lease = "null") =>
    `insert into google_calendar_connections (chapter_id, user_id, refresh_token_sealed, status, sync_due_at, sync_lease_until)
       values ('${CHAPTER}', '${USER}', 'sealed', '${status}', ${at(dueAt)}, ${lease});`;
  const folder = (status, dueAt, lease = "null") =>
    `insert into chapter_drive_connections (chapter_id, folder_id, folder_name, connected_by, status, sync_due_at, sync_lease_until)
       values ('${CHAPTER}', 'f', 'F', '${USER}', '${status}', ${at(dueAt)}, ${lease});`;
  const access = (state, dueAt, checkAt, lease = "null") =>
    `insert into chapter_drive_access (chapter_id, folder_id, state, requested_by, due_at, check_due_at, lease_until)
       values ('${CHAPTER}', 'f', '${state}', '${USER}', ${dueAt === null ? "null" : at(dueAt)}, ${at(checkAt)}, ${lease});`;
  const driveLink = (dueAt, lease = "null") =>
    `insert into chapter_documents (id, chapter_id, title, storage_path, uploaded_by)
       values ('${DOCUMENT}', '${CHAPTER}', 'D', 'p/d', '${USER}');
     delete from corpus_sources; -- the document queued one
     insert into chapter_drive_links (chapter_id, document_id, file_id, linked_by, sync_due_at, sync_lease_until)
       values ('${CHAPTER}', '${DOCUMENT}', 'file', '${USER}', ${at(dueAt)}, ${lease});`;
  const discord = (status, lease = "null") =>
    `insert into discord_imports (chapter_id, consent_acknowledged_at, status, lease_expires_at)
       values ('${CHAPTER}', now(), '${status}', ${lease});`;
  const corpus = (status, fingerprint, nextAt) =>
    `insert into corpus_sources (chapter_id, source_type, source_id, status, index_fingerprint, next_attempt_at)
       values ('${CHAPTER}', 'chapter_document', gen_random_uuid(), '${status}', ${fingerprint}, ${at(nextAt)});`;

  try {
    await db.exec(`
      begin;
      update members set chat_timeout_until = null where chat_timeout_until is not null;
      delete from chat_message_links;
      delete from meeting_date_reminders;
      delete from chat_message_reminders;
      delete from chat_scheduled_messages;
      delete from google_calendar_connections;
      delete from google_calendar_oauth_states;
      delete from chapter_drive_links;
      delete from chapter_drive_access;
      delete from chapter_drive_connections;
      delete from discord_imports;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email) values ('${USER}', gen_random_uuid(), 'a6061@example.test');
      insert into members (id, user_id, chapter_id) values ('${MEMBER}', '${USER}', '${CHAPTER}');
      insert into chat_channels (id, chapter_id, name, type) values ('${CHANNEL}', '${CHAPTER}', 'g', 'PUBLIC');
      insert into chat_messages (id, channel_id, sender_id, content) values ('${MESSAGE}', '${CHANNEL}', '${USER}', 'hi');
      insert into meetings (id, chapter_id, event_name, event_start_time, meeting_type)
        values ('${MEETING}', '${CHAPTER}', 'M', now(), 'chapter');
      -- Last: the message and the minutes above queue corpus sources.
      delete from corpus_sources;
    `);

    const timeout = (offset) =>
      `update members set chat_timeout_until = ${at(offset)} where id = '${MEMBER}';`;
    const chatReminder = (offset, fired = "null") =>
      `insert into chat_message_reminders (user_id, message_id, chapter_id, remind_at, fired_at)
         values ('${USER}', '${MESSAGE}', '${CHAPTER}', ${at(offset)}, ${fired});`;
    const scheduled = (offset, status = "pending", lease = "null") =>
      `insert into chat_scheduled_messages (chapter_id, channel_id, user_id, member_id, content, send_at, status, failure_reason, lease_until)
         values ('${CHAPTER}', '${CHANNEL}', '${USER}', '${MEMBER}', 'hi', ${at(offset)}, '${status}',
                 ${status === "failed" ? "'send_failed'" : "null"}, ${lease});`;

    const cases = [
      ["nothing due", "select 1;", []],
      // ChatTimeoutSweepService
      [
        "a chat timeout that ended a minute ago",
        timeout("-1 minute"),
        ["chat_timeouts"],
      ],
      ["a chat timeout that ends in a minute", timeout("1 minute"), []],
      // LinkTitleSweepService
      ["a link posted yesterday with no title", link(), ["link_titles"]],
      ["a link that has its title", link(", title", ", 'T'"), []],
      ["a link that used its three tries", link(", title_attempts", ", 3"), []],
      ["a link taken out of its message", link(", removed_at", ", now()"), []],
      [
        "a link posted 31 days ago",
        link().replace(at("-1 day"), at("-31 days")),
        [],
      ],
      [
        "a link whose last read failed 10 minutes ago",
        link(", title_checked_at", `, ${at("-10 minutes")}`),
        [],
      ],
      [
        "a link whose last read failed 2 hours ago",
        link(", title_checked_at", `, ${at("-2 hours")}`),
        ["link_titles"],
      ],
      // MeetingDateReminderSweepService
      [
        "a meeting-date reminder due a minute ago",
        `insert into meeting_date_reminders (user_id, chapter_id, meeting_id, day, text, remind_at)
           values ('${USER}', '${CHAPTER}', '${MEETING}', '2091-03-04', 'x', ${at("-1 minute")});`,
        ["meeting_date_reminders"],
      ],
      [
        "a meeting-date reminder due in a minute",
        `insert into meeting_date_reminders (user_id, chapter_id, meeting_id, day, text, remind_at)
           values ('${USER}', '${CHAPTER}', '${MEETING}', '2091-03-04', 'x', ${at("1 minute")});`,
        [],
      ],
      // ChatReminderSweepService
      [
        "a chat reminder due a minute ago",
        chatReminder("-1 minute"),
        ["chat_reminders"],
      ],
      ["a chat reminder already fired", chatReminder("-1 minute", "now()"), []],
      ["a chat reminder due in a minute", chatReminder("1 minute"), []],
      // ChatScheduledMessageSweepService
      [
        "a scheduled message due a minute ago",
        scheduled("-1 minute"),
        ["chat_scheduled_messages"],
      ],
      ["a scheduled message due in a minute", scheduled("1 minute"), []],
      [
        "a scheduled message that failed for good",
        scheduled("-1 minute", "failed"),
        [],
      ],
      [
        "a scheduled message another replica holds",
        scheduled("-1 minute", "pending", at("1 minute")),
        [],
      ],
      [
        "a scheduled message whose lease ran out",
        scheduled("-1 minute", "pending", at("-1 minute")),
        ["chat_scheduled_messages"],
      ],
      // GoogleCalendarSyncSweepService: the claim, and the sign-in reap
      [
        "a calendar due to sync",
        calendar("active", "-1 minute"),
        ["google_calendar"],
      ],
      ["a calendar not yet due", calendar("active", "1 minute"), []],
      [
        "a calendar due but held by another replica",
        calendar("active", "-1 minute", at("5 minutes")),
        [],
      ],
      [
        "a calendar waiting to reconnect",
        calendar("needs_reconnect", "-1 minute"),
        [],
      ],
      [
        "a calendar being disconnected, not yet due",
        calendar("disconnecting", "1 hour"),
        ["google_calendar"],
      ],
      [
        "a Google sign-in expired two days ago",
        `insert into google_calendar_oauth_states (chapter_id, user_id, return_to, code_verifier, expires_at)
           values ('${CHAPTER}', '${USER}', '/', 'v', ${at("-2 days")});`,
        ["google_calendar"],
      ],
      [
        "a Google sign-in expired an hour ago",
        `insert into google_calendar_oauth_states (chapter_id, user_id, return_to, code_verifier, expires_at)
           values ('${CHAPTER}', '${USER}', '/', 'v', ${at("-1 hour")});`,
        [],
      ],
      // GoogleDriveSyncSweepService: folders, then linked files
      [
        "a Drive folder due to sync",
        folder("active", "-1 minute"),
        ["google_drive_folders"],
      ],
      [
        "a Drive folder with no access, due",
        folder("no_access", "-1 minute"),
        ["google_drive_folders"],
      ],
      ["a Drive folder not yet due", folder("active", "1 minute"), []],
      [
        "a Drive folder being disconnected",
        folder("disconnecting", "1 hour"),
        ["google_drive_folders"],
      ],
      [
        "a Drive folder held by another replica",
        folder("disconnecting", "1 hour", at("5 minutes")),
        [],
      ],
      // GoogleDriveAccessSweepService
      [
        "Drive access with a change to make",
        access("on", "-1 minute", "20 hours"),
        ["google_drive_access"],
      ],
      [
        "Drive access due its daily check",
        access("on", null, "-1 minute"),
        ["google_drive_access"],
      ],
      [
        "a Drive access review to read",
        access("review", "-1 minute", "20 hours"),
        ["google_drive_access"],
      ],
      ["Drive access with nothing changed", access("on", null, "20 hours"), []],
      [
        "Drive access held by another replica",
        access("on", "-1 minute", "-1 minute", at("2 minutes")),
        [],
      ],
      [
        "a linked Drive file due",
        driveLink("-1 minute"),
        ["google_drive_links"],
      ],
      ["a linked Drive file not yet due", driveLink("1 minute"), []],
      [
        "a linked Drive file held by another replica",
        driveLink("-1 minute", at("5 minutes")),
        [],
      ],
      // DiscordImportWorkerService
      ["a Discord import ready to run", discord("ready"), ["discord_imports"]],
      [
        "a Discord import running on a lapsed lease",
        discord("running", at("-1 minute")),
        ["discord_imports"],
      ],
      [
        "a Discord import held by a live lease",
        discord("running", at("1 minute")),
        [],
      ],
      [
        "a Discord import being purged",
        discord("purging"),
        ["discord_imports"],
      ],
      ["a Discord draft", discord("draft"), []],
      ["a finished Discord import", discord("completed"), []],
      // CorpusIndexSweepService
      [
        "a corpus source waiting to index",
        corpus("pending", "null", "-1 minute"),
        ["corpus_index"],
      ],
      [
        "a corpus source waiting on its retry",
        corpus("pending", "null", "1 minute"),
        [],
      ],
      [
        "a source indexed under this fingerprint",
        corpus("indexed", `'${FINGERPRINT}'`, "-1 minute"),
        [],
      ],
      // Both sides of the fingerprint test: '…p1' sorts below '…p2' (a
      // pipeline bump), 'model.768…' above it.
      [
        "a source indexed under the previous pipeline",
        corpus("indexed", "'model.1536.p1'", "-1 minute"),
        ["corpus_index"],
      ],
      [
        "a source indexed under another model",
        corpus("indexed", "'model.768.p1'", "-1 minute"),
        ["corpus_index"],
      ],
      [
        "a skipped source never indexed",
        `insert into corpus_sources (chapter_id, source_type, source_id, status, skip_reason, index_fingerprint, next_attempt_at)
           values ('${CHAPTER}', 'chapter_document', gen_random_uuid(), 'skipped', 'no_text', null, ${at("-1 minute")});`,
        ["corpus_index"],
      ],
    ];
    for (const [name, sql, expected] of cases) {
      let got;
      let claimed = [];
      try {
        ({ answer: got, claimed } = await dueWith(sql));
      } catch (e) {
        got = String(e?.message ?? e).split("\n")[0];
      }
      const ok =
        Array.isArray(got) && JSON.stringify(got) === JSON.stringify(expected);
      check(
        `${name}: ${expected.length ? expected.join(", ") : "nothing due"}`,
        ok,
        { got },
      );
      // A claim that takes a row names its job. (Google Calendar's name can
      // also come from an expired sign-in alone, so only this direction.)
      const missed = claimed.filter(
        (key) => !(Array.isArray(got) && got.includes(key)),
      );
      if (missed.length > 0) {
        check(`${name}: every claim that takes a row is named`, false, {
          claimed,
          got,
        });
      }
    }
  } catch (e) {
    check(
      "scheduled-work-due scenario ran",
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
