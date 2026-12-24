import { readdirSync, readFileSync } from "node:fs";
import { db, miss } from "../harness.mjs";

// ─── What the Members page counts (20261224075748, #8969) ────────────────────
//
// `lake_state` and `chapter_weeks` on made-up rows, one for each thing that
// would bend a count: old Discord messages, the app's own posts and cards, an
// officer's tick, a week's edge in New York, the team, an expired invite, a
// phone left behind, a day that has turned in UTC only. Then what a deletion, a
// removal, a change of mind and a while with recording off leave.

const P = "1a4e8969-0000-4000-8000-0000000000";
const [NORTH, OFF, COUNCIL] = [`${P}c1`, `${P}c2`, `${P}c3`];
const REVIEW = "c0ffee00-0000-4000-8000-000000000001";
const SYNTHETIC = "d0e9a1c0-0000-4000-8000-000000000001";
const APP = "00000000-0000-0000-0000-000000000000";
const TEAM = `${P}ff`;
// Eleven members beside the team's own account.
const U = Array.from(
  { length: 12 },
  (_, n) => `${P}${String(n).padStart(2, "0")}`,
);
const [CHANNEL, DM, EVENT, MESSAGE] = [`${P}d1`, `${P}d2`, `${P}d3`, `${P}d4`];
const ROLE = {
  president: `${P}a1`,
  chair: `${P}a2`,
  actives: `${P}a3`,
  newMember: `${P}a4`,
  tag: `${P}a5`,
};
const TIER = { top: `${P}b1`, actives: `${P}b2`, below: `${P}b3` };

const check = (name, got, want) => {
  const [g, w] = [got, want].map((value) => JSON.stringify(value));
  if (g === w) return console.log(`OK    ${name} (#8969)`);
  miss();
  console.log(`MISS  ${name} (#8969)\n        ↳ expected ${w}, got ${g}`);
};
const one = async (sql, params) =>
  Object.values((await db.query(sql, params)).rows[0])[0];
const insert = async (table, rows) => {
  for (const row of rows) {
    const columns = Object.keys(row);
    await db.query(
      `insert into ${table} (${columns}) values (${columns.map((_, i) => `$${i + 1}`)})`,
      Object.values(row),
    );
  }
};
const state = () => one(`select lake_state($1)`, [[TEAM]]);
// A Wednesday: the answer starts on its Monday, October 26.
const weeks = () => one(`select chapter_weeks('2026-10-28', $1)`, [[TEAM]]);
const week = (all, monday, chapter = NORTH) =>
  all.find((row) => row.chapter_id === chapter && row.week === monday)?.kinds;
const counts = (times, people, most_by_one, still_in = people) => ({
  times,
  people,
  still_in,
  most_by_one,
});
// jsonb orders an object's keys its own way.
const sorted = (
  object,
  line = ([kind, c]) =>
    [kind, c.times, c.people, c.still_in, c.most_by_one].join(" "),
) => Object.entries(object).map(line).sort();

console.log(
  "\n=== Functional: what the Members page counts (20261224075748) ===",
);
await db.exec("begin");
try {
  await insert(
    "users",
    [...U.slice(1), TEAM].map((id) => ({
      id,
      supabase_auth_id: id,
      email: `lake-${id.slice(-2)}@example.com`,
      display_name: "Lake Tier",
    })),
  );
  const founding = (id, founding_number, more) => ({
    id,
    name: `Lake ${founding_number}`,
    university: "ST",
    billing_start: "founding",
    founding_number,
    subscription_status: "active",
    created_at: "2026-10-20T12:00Z",
    ...more,
  });
  await insert("chapters", [
    founding(NORTH, 25, { card_on_file: true }),
    founding(OFF, 24, { analytics_opt_out: true }),
  ]);
  // Saved again with recording on, as it was: that begins nothing anew.
  await db.query(
    `update chapters set analytics_opt_out = false where id = $1`,
    [NORTH],
  );
  await insert("schools", [
    { id: `${P}e1`, name: "Lake School", short_name: "LS" },
  ]);
  await insert("chapters", [
    {
      id: COUNCIL,
      name: "Lake Council",
      university: "LS",
      kind: "council",
      council_type: "ifc",
      council_school_id: `${P}e1`,
      recruitment_model: "open_bidding",
      org_archetype: "council",
      created_at: "2026-12-01T12:00Z",
    },
  ]);
  await db.query(
    `insert into chapters (id, name, university) values ($1, 'App Review', 'ST')
     on conflict (id) do nothing`,
    [REVIEW],
  );
  await insert(
    "role_tiers",
    Object.values(TIER).map((id, i) => ({
      id,
      chapter_id: NORTH,
      position: i + 1,
      name: `Tier ${i}`,
    })),
  );
  const role = (id, name, more) => ({ id, chapter_id: NORTH, name, ...more });
  await insert("roles", [
    role(ROLE.president, "Lead", { permissions: ["*"] }),
    role(ROLE.chair, "Chair", { tier_id: TIER.top }),
    role(ROLE.actives, "Brothers", {
      tier_id: TIER.actives,
      system_key: "MEMBER",
    }),
    role(ROLE.newMember, "New", { tier_id: TIER.below }),
    role(ROLE.tag, "First floor"),
  ]);
  // u1 to u5 hold one role each, and the rest are actives.
  const held = Object.values(ROLE);
  const inCouncil = (user_id, created_at) => ({
    user_id,
    chapter_id: COUNCIL,
    created_at,
  });
  await insert("members", [
    ...U.slice(1).map((user_id, i) => ({
      user_id,
      chapter_id: NORTH,
      role_ids: [held[i] ?? ROLE.actives],
      created_at:
        i + 1 === 11
          ? "2026-11-01T02:00Z" // still October 31 in New York
          : `2026-10-${21 + i}T12:00Z`,
    })),
    {
      user_id: TEAM,
      chapter_id: NORTH,
      role_ids: [ROLE.chair],
      created_at: "2026-10-20T12:00Z",
    },
    // Ten in the chapter with recording off, then one who never came back.
    ...U.slice(1).map((user_id, i) => ({
      user_id,
      chapter_id: OFF,
      created_at: i < 10 ? "2026-10-21T12:00Z" : "2026-12-06T12:00Z",
    })),
    // Never back: seen on the day they joined, not seen at all, and seen on a
    // day that is their second in New York only.
    inCouncil(U[1], "2026-12-06T12:00Z"),
    inCouncil(U[2], "2026-12-06T12:00Z"),
    inCouncil(U[7], "2026-12-07T01:00Z"),
    // Back the next day, joined before that was kept, and joined yesterday.
    inCouncil(U[3], "2026-12-05T12:00Z"),
    inCouncil(U[4], "2026-12-04T12:00Z"),
    inCouncil(U[5], new Date(Date.now() - 86_400_000)),
    inCouncil(TEAM, "2026-12-06T12:00Z"),
  ]);
  const seen = (user_id, last_seen_on, app = "web") => ({
    user_id,
    app,
    last_seen_on,
  });
  await insert("member_app_seen", [
    seen(U[1], "2026-12-06"),
    seen(U[7], "2026-12-07"),
    seen(U[3], "2026-12-05"),
    seen(U[3], "2026-12-06", "mobile"),
  ]);
  const phone = (user_id, notifications_enabled, last_registered_at) => ({
    user_id,
    token: `lake-${user_id}-${last_registered_at}`,
    notifications_enabled,
    last_registered_at,
  });
  await insert("push_tokens", [
    phone(U[1], true, "2026-12-01"),
    phone(U[2], false, "2026-12-01"),
    phone(U[3], null, "2026-12-01"),
    // Left behind: 40 days older than the phone in use, which is off.
    phone(U[4], true, "2026-10-22"),
    phone(U[4], false, "2026-12-01"),
    // Two phones in use, one of them on.
    phone(U[5], true, "2026-11-20"),
    phone(U[5], false, "2026-12-01"),
    phone(TEAM, true, "2026-12-01"),
  ]);
  const invite = (n, created_at, more) => ({
    token: `lake-${n}`,
    chapter_id: NORTH,
    role: "Everyone",
    created_by: U[1],
    created_at,
    expires_at: "2026-10-30",
    ...more,
  });
  await insert("invites", [
    invite(1, "2026-10-22T12:00Z"),
    invite(2, "2026-10-25T12:00Z", { expires_at: "2099-01-01" }),
    invite(3, "2026-10-21T12:00Z", { used_at: "2026-10-22" }),
    invite(4, "2026-10-21T12:00Z", {
      used_at: "2026-10-22",
      revoked_at: "2026-10-22",
    }),
    // A link to share, on October 20 in New York. Nobody can use it up.
    invite(5, "2026-10-21T03:00Z", { reusable: true }),
    // The team's invites are the chapter's too, and this is its oldest.
    invite(6, "2026-10-20T12:00Z", { created_by: TEAM }),
    invite(7, "2026-10-22T12:00Z", { chapter_id: OFF }),
  ]);

  const event = (start_time, more) => ({
    chapter_id: NORTH,
    name: "Lake event",
    start_time,
    end_time: start_time,
    created_by: U[1],
    created_at: "2026-10-26T12:00Z",
    ...more,
  });
  await insert("events", [
    event("2026-10-28T02:00Z", { id: EVENT }), // October 27 in New York
    event("2026-11-04T02:00Z", { parent_event_id: EVENT }),
    event("2099-01-01T02:00Z", { parent_event_id: EVENT }),
    event("2026-09-01T02:00Z", { created_by: null }),
    event("2026-10-22T02:00Z", {
      created_by: TEAM,
      calendar_only: true,
      point_value: 0,
    }),
    event("2026-10-28T02:00Z", { chapter_id: OFF }),
    event("2099-01-01T02:00Z", { chapter_id: OFF }),
    // All day, on the day the council started, at noon.
    event("2026-12-01T05:00Z", {
      chapter_id: COUNCIL,
      end_time: "2026-12-02T05:00Z",
      timing: "all_day",
      start_date: "2026-12-01",
      end_date: "2026-12-01",
    }),
  ]);
  await insert("event_attendance", [
    {
      event_id: EVENT,
      user_id: U[1],
      status: "PRESENT",
      check_in_time: "2026-10-28T02:00Z",
    },
    {
      event_id: EVENT,
      user_id: U[2],
      status: "PRESENT",
      check_in_time: "2026-10-28T02:00Z",
      checked_in_by: U[1],
    },
    { event_id: EVENT, user_id: U[3], status: "LATE", marked_by: U[1] },
  ]);

  const channel = (id, chapter_id, more) => ({
    id,
    chapter_id,
    type: "PUBLIC",
    name: `lake-${id.slice(-2)}`,
    ...more,
  });
  await insert("chat_channels", [
    channel(CHANNEL, NORTH),
    channel(DM, NORTH, { type: "DM", member_ids: [U[1], U[2]] }),
    channel(`${P}d5`, OFF),
    channel(`${P}d6`, COUNCIL),
  ]);
  const said = (sender_id, created_at, more) => ({
    channel_id: CHANNEL,
    sender_id,
    created_at,
    content: "x",
    ...more,
  });
  await insert("chat_messages", [
    said(U[1], "2026-10-26T03:59:59Z"), // a Sunday night: the week before
    said(U[1], "2026-10-26T04:00Z", { id: MESSAGE }),
    said(U[1], "2026-10-27T12:00Z", { channel_id: DM }),
    // The clocks went back that morning. Still Sunday, then Monday.
    said(U[2], "2026-11-02T04:59Z"),
    said(U[3], "2026-11-02T05:00Z", { kind: "poll" }),
    said(U[5], "2026-11-03T12:00Z", { kind: "announcement" }),
    said(U[4], "2026-11-04T12:00Z"),
    said(U[4], "2026-10-26T12:00Z", {
      kind: "imported",
      metadata: { discord_import_id: "lake" },
    }),
    said(U[4], "2026-10-26T12:00Z", { kind: "task" }),
    said(U[6], "2026-10-26T12:00Z", { id: `${P}d7`, is_deleted: true }),
    said(APP, "2026-10-26T12:00Z"),
    said(TEAM, "2026-10-26T12:00Z"),
    // The line that says who changed the chat's background.
    said(U[6], "2026-10-26T12:00Z", { metadata: { chat_background: true } }),
    // One person in two chapters, in one week.
    said(U[1], "2026-12-08T12:00Z"),
    said(U[1], "2026-12-08T12:00Z", { channel_id: `${P}d6` }),
    // Five people, while their chapter's recording is off.
    ...U.slice(1, 6).map((id) =>
      said(id, "2026-10-27T12:00Z", { channel_id: `${P}d5` }),
    ),
  ]);
  await insert(
    "chat_message_actions",
    [
      [U[2], "reaction:👍"],
      [U[2], "reaction:🎉"],
      [U[3], "vote", { option_id: ["a"] }],
      [U[3], "signup", { slot_ids: ["a"] }],
      [U[4], "availability", { answers: { a: "yes" } }],
      [U[5], "something-older"],
      [TEAM, "reaction:👍"],
      // Every pick taken back, and a reaction to a message since deleted.
      [U[6], "vote", { option_id: [] }],
      [U[6], "signup", { slot_ids: [] }],
      [U[6], "availability", { answers: {} }],
      [U[6], "reaction:👍", {}, `${P}d7`],
    ].map(([user_id, action_type, payload = {}, message_id = MESSAGE]) => ({
      message_id,
      user_id,
      action_type,
      payload,
      created_at: "2026-10-28T12:00Z",
    })),
  );
  const task = (more) => ({
    chapter_id: NORTH,
    title: "Lake task",
    assignee_id: U[5],
    created_by: U[1],
    due_date: "2026-11-01",
    ...more,
  });
  await insert("tasks", [
    task({
      status: "COMPLETED",
      completed_at: "2026-10-29T12:00Z",
      completed_by: U[1],
    }),
    task({}),
  ]);
  await insert("meetings", [
    {
      chapter_id: NORTH,
      event_name: "Lake meeting",
      event_start_time: "2026-10-28",
      meeting_type: "chapter",
      status: "posted",
      posted_by: U[2],
      posted_at: "2026-10-28T12:00Z",
    },
  ]);

  const before = await state();
  const chapter = (id) => before.chapters.find((c) => c.id === id);
  const { oldest_invite_days, ...north } = chapter(NORTH);
  check(
    "a chapter's row: counts without the team, dates in New York",
    Object.entries(north).sort(([a], [b]) => (a < b ? -1 : 1)),
    [
      ["can_notify", 2],
      ["card_on_file", true],
      ["first_event_on", "2026-10-27"],
      ["first_invite_on", "2026-10-20"],
      ["five_writing_on", "2026-11-04"],
      ["founding_number", 25],
      ["free_place", true],
      ["id", NORTH],
      ["invites_unused", 3],
      ["kind", "chapter"],
      ["last_joined_on", "2026-10-31"],
      ["members", 11],
      ["name", "Lake 25"],
      ["never_returned", 0],
      ["officers", 2],
      ["plan", "active"],
      ["recorded_since", "2026-10-20"],
      ["recording_off", false],
      ["started_on", "2026-10-20"],
      ["tenth_member_on", "2026-10-30"],
    ],
  );
  check(
    "the oldest unused invite's age, though it has expired",
    oldest_invite_days,
    await one(
      `select (now() at time zone 'America/New_York')::date - date '2026-10-20'`,
    ),
  );
  const council = chapter(COUNCIL);
  check(
    "a council: no free place, who joined and never came back, an event on its first day",
    [
      council.kind,
      council.free_place,
      council.members,
      council.never_returned,
      council.first_event_on,
    ],
    ["council", false, 6, 3, "2026-12-01"],
  );
  check(
    "a chapter with recording off says that, and that it holds a free place",
    chapter(OFF),
    { id: OFF, free_place: true, recording_off: true },
  );
  check(
    "the synthetic and the App Review chapter are left out of both",
    [...before.chapters, ...(await weeks())].filter((row) =>
      [SYNTHETIC, REVIEW].includes(row.id ?? row.chapter_id),
    ),
    [],
  );

  const first = await weeks();
  check(
    "a week's acts by kind: how many, by how many people, the most by one",
    sorted(week(first, "2026-10-26")),
    sorted({
      any: counts(11, 4, 4),
      check_in: counts(1, 1, 1),
      event_made: counts(1, 1, 1),
      joined: counts(6, 6, 1),
      message: counts(3, 2, 2),
      minutes: counts(1, 1, 1),
      reaction: counts(2, 1, 2),
      rsvp: counts(2, 2, 1),
      task: counts(1, 1, 1),
      vote: counts(1, 1, 1),
    }),
  );
  check(
    "a poll and an announcement are messages their sender posted",
    sorted(week(first, "2026-11-02")),
    sorted({ any: counts(3, 3, 1), message: counts(3, 3, 1) }),
  );
  check("a quiet week is there, with zero", week(first, "2026-11-09"), {
    any: { times: 0, people: 0, still_in: 0, most_by_one: 0 },
  });
  check(
    "one person in two chapters counts in each, for what they did there",
    [NORTH, COUNCIL].map((id) => week(first, "2026-12-07", id).message),
    [counts(1, 1, 1), counts(1, 1, 1)],
  );
  const northWeeks = first.filter((row) => row.chapter_id === NORTH);
  check(
    "every week from the Monday asked for to this one, and none before",
    [northWeeks[0].week, northWeeks.at(-1).week, northWeeks.length],
    Object.values(
      (
        await db.query(
          `select '2026-10-26' as from, to_char(w, 'YYYY-MM-DD') as to,
                  (w::date - date '2026-10-26') / 7 + 1 as weeks
             from date_trunc('week', now() at time zone 'America/New_York') as w`,
        )
      ).rows[0],
    ),
  );
  check(
    "a chapter that started since has weeks from the one it started in",
    first.find((row) => row.chapter_id === COUNCIL).week,
    "2026-11-30",
  );
  check(
    "a chapter with recording off has no weeks",
    first.filter((row) => row.chapter_id === OFF),
    [],
  );
  check(
    "no person's id is in a chapter's row or a week",
    [...U.slice(1), TEAM].filter((id) =>
      JSON.stringify([before.chapters, first]).includes(id),
    ),
    [],
  );

  // u2 deletes their account, and u6 is removed.
  await db.query(`select anonymize_user($1, false)`, [U[2]]);
  await db.query(
    `delete from members where user_id = $1 and chapter_id = $2`,
    [U[6], NORTH],
  );
  const left = week(await weeks(), "2026-10-26");
  check(
    "what a deleted account did still counts, though it is no longer in; someone removed no longer joined",
    [left.any, left.message, left.joined],
    [counts(11, 4, 4, 3), counts(3, 2, 2, 1), counts(5, 5, 1)],
  );
  await insert("members", [
    { user_id: U[6], chapter_id: NORTH, created_at: "2026-12-08T12:00Z" },
  ]);
  check(
    "someone removed and back joined the day they came back",
    [
      (await state()).chapters.find((c) => c.id === NORTH).last_joined_on,
      week(await weeks(), "2026-12-07").joined,
    ],
    ["2026-12-08", counts(1, 1, 1)],
  );
  const after = await state();
  // u9 left before there were records.
  await db.query(
    `update users set deleted_at = '2026-12-23T23:59Z' where id = $1`,
    [U[9]],
  );
  check(
    "a deleted account is on the list, and only then, unless it left before records began",
    [before, after, await state()].map((s) =>
      s.deleted.filter((id) => U.includes(id)),
    ),
    [[], [U[2]], [U[2]]],
  );
  await db.query(`update users set deleted_at = null where id = $1`, [U[9]]);

  await db.query(
    `delete from chat_message_actions where user_id = $1 and action_type like 'reaction:%'`,
    [U[2]],
  );
  await db.query(
    `update chat_message_actions set created_at = '2026-11-18T12:00Z' where user_id = $1 and action_type = 'vote'`,
    [U[3]],
  );
  await db.query(
    `update tasks set status = 'TODO', completed_at = null, completed_by = null where chapter_id = $1`,
    [NORTH],
  );
  await db.query(`delete from events where $1 in (id, parent_event_id)`, [
    EVENT,
  ]);
  const changed = await weeks();
  check(
    "a reaction taken back, a task sent back and a deleted event with its check-ins no longer count, and a changed vote moves to its new week",
    [
      Object.keys(week(changed, "2026-10-26")).sort(),
      week(changed, "2026-11-16").vote,
    ],
    [["any", "joined", "message", "minutes", "rsvp"], counts(1, 1, 1)],
  );

  // The migration's own statement, for a chapter that turned recording off and
  // on before there was a trigger to date it. It has nothing to do on replay.
  const MIGRATIONS = new URL("../../../supabase/migrations/", import.meta.url);
  const file = readdirSync(MIGRATIONS).find((f) =>
    f.endsWith("_lake_state.sql"),
  );
  const [backfill] = /^update public\.chapters c$[^;]*;/m.exec(
    readFileSync(new URL(file, MIGRATIONS), "utf8"),
  );
  await insert(
    "chapter_audit_log",
    [
      [
        NORTH,
        "2026-12-02T12:00Z",
        { analytics_opt_out: { from: false, to: true } },
      ],
      [
        COUNCIL,
        "2026-12-03T12:00Z",
        { analytics_opt_out: { from: true, to: false } },
      ],
      [
        COUNCIL,
        "2026-12-05T12:00Z",
        { analytics_opt_out: { from: true, to: false } },
      ],
      [
        COUNCIL,
        "2026-12-07T12:00Z",
        { require_member_photos: { from: true, to: false } },
      ],
    ].map(([chapter_id, created_at, diff]) => ({
      chapter_id,
      action: "chapter_config_updated",
      target_type: "chapter",
      created_at,
      diff,
    })),
  );
  await db.query(backfill);
  const restarted = (await state()).chapters;
  check(
    "a chapter that turned recording back on before this shipped starts from the last time it did",
    [NORTH, COUNCIL].map((id) => {
      const found = restarted.find((c) => c.id === id);
      return [found.recorded_since, found.never_returned, found.first_event_on];
    }),
    [
      ["2026-10-20", 1, null],
      ["2026-12-05", 2, null],
    ],
  );

  await db.query(
    `update chapters set analytics_opt_out = false where id = $1`,
    [OFF],
  );
  await insert("chat_messages", [
    said(U[1], new Date(), { channel_id: `${P}d5` }),
    // A minute before: this week too, and recording was off.
    said(U[2], new Date(Date.now() - 60_000), { channel_id: `${P}d5` }),
  ]);
  const back = (await state()).chapters.find((c) => c.id === OFF);
  const today = await one(
    `select (now() at time zone 'America/New_York')::date::text`,
  );
  check(
    "recording turned on again starts that day: its size is told, and nothing that happened before",
    [
      sorted(back, ([key, value]) => `${key} ${value}`),
      (await weeks())
        .filter((row) => row.chapter_id === OFF)
        .map((row) => sorted(row.kinds)),
    ],
    [
      sorted(
        {
          can_notify: 2,
          card_on_file: false,
          first_event_on: null,
          first_invite_on: null,
          five_writing_on: null,
          founding_number: 24,
          free_place: true,
          id: OFF,
          invites_unused: 0,
          kind: "chapter",
          last_joined_on: null,
          members: 10,
          name: "Lake 24",
          never_returned: 0,
          officers: 0,
          oldest_invite_days: null,
          plan: "active",
          recorded_since: today,
          recording_off: false,
          started_on: "2026-10-20",
          tenth_member_on: null,
        },
        ([key, value]) => `${key} ${value}`,
      ),
      [sorted({ any: counts(1, 1, 1), message: counts(1, 1, 1) })],
    ],
  );

  check(
    "no list of the team's accounts, or a lost id in it, no answer: never a zero",
    [
      await one(`select lake_state(null)`),
      await one(`select lake_state($1)`, [[TEAM, null]]),
      await one(`select chapter_weeks('2026-10-28', null)`),
      await one(`select chapter_weeks('2026-10-28', $1)`, [[TEAM, null]]),
    ],
    [null, null, null, null],
  );
  await db.exec(`set role service_role`);
  const asService = [await state(), await weeks()].map(Boolean);
  await db.exec(`reset role`);
  check(
    "the API's role reads both, a signed-in or anonymous client neither",
    [
      ...asService,
      (
        await db.query(
          `select r, f from unnest(array['anon', 'authenticated']) as r,
                  unnest(array['lake_state(uuid[])', 'chapter_weeks(date, uuid[])']) as f
            where has_function_privilege(r, 'public.' || f, 'execute')`,
        )
      ).rows,
    ],
    [true, true, []],
  );
} catch (e) {
  miss();
  console.log(
    `MISS  what the Members page counts (#8969)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
} finally {
  // The role too: `set role` in a transaction goes with it.
  await db.exec("rollback");
}
