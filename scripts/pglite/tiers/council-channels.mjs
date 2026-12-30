import { readFileSync } from "node:fs";

import { db, miss } from "../harness.mjs";

// ─── Functional: a council's job channels (council_channels.sql, #9340) ─────
//
// `spec/behavior/chat/between-chapters.md`, on the functions the API, the read
// policies and the triggers call:
//
//   - who has a seat, for which chapter and from which day, and that nobody
//     else reads, hears or counts anything;
//   - a chapter named in `p_chapter_id` that the person has no seat for gets
//     nothing;
//   - a block made anywhere hides the person, and a removal still gets through;
//   - presence, link rows, previews and a chapter's own lists leave them out;
//   - reports to Frapp never show someone what they are part of.
console.log("\n=== Functional: council channels (#9340) ===");

const P = "c9340000-0000-4000-8000-0000000000";
const id = (end) => P + end;

const check = (name, got, want) => {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)];
  if (a === b) {
    console.log(`OK    ${name}`);
  } else {
    miss();
    console.log(`MISS  ${name}\n        ↳ got ${a}, want ${b}`);
  }
};
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

/** COUNCIL_JOBS as its source has it: "Exec board", then the ten in the list. */
function councilJobs() {
  // Each path is written whole: the CI filter's own test reads them here.
  const officers = readFileSync(
    new URL(
      "../../../packages/validation/src/council-officers.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const events = readFileSync(
    new URL(
      "../../../packages/validation/src/council-events.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const exec = /COUNCIL_EXEC_BOARD = "([^"]+)"/.exec(officers)[1];
  const rest = /COUNCIL_EVENT_ROLE_STARTS = \[([^\]]+)\]/.exec(events)[1];
  return [exec, ...[...rest.matchAll(/"([^"]+)"/g)].map((m) => m[1])];
}

try {
  await db.exec("begin");
  await db.exec(`
    create schema if not exists realtime;
    create table realtime.sent (payload jsonb, event text, topic text, private boolean);
    create or replace function realtime.send(
      payload jsonb, event text, topic text, private boolean default true
    ) returns void language sql as $$
      insert into realtime.sent values (payload, event, topic, private)
    $$;
    create or replace function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('t.uid', true), '')::uuid
    $$;
  `);

  // ── The channels ──────────────────────────────────────────────────────────

  const COUNCIL = id("c0");
  // Against the order the ids sort in: "both" joined Alpha first, not the lower id.
  const [B, A, Z] = ["a1", "a2", "a3"].map(id);
  await q(
    `insert into schools (id, name, short_name, status) values ($1, 'CC', 'CC', 'verified')`,
    [id("50")],
  );
  await q(
    `insert into chapters (id, name, university)
     values ($1, 'Alpha', 'CC'), ($2, 'Beta', 'CC'), ($3, 'Zeta', 'CC')`,
    [A, B, Z],
  );
  await q(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype)
     values ($1, 'IFC', 'CC', 'council', 'ifc', 'open_bidding', $2, 'council')`,
    [COUNCIL, id("50")],
  );
  check(
    "a council waiting for approval has no channels",
    (await q(`select 1 from chat_channels where chapter_id = $1`, [COUNCIL]))
      .length,
    0,
  );

  for (const _ of ["approved", "approved again"]) {
    await q(`update chapters set council_verified_at = now() where id = $1`, [
      COUNCIL,
    ]);
  }
  check(
    "council_jobs() is COUNCIL_JOBS in lower case",
    (await one(`select council_jobs() as jobs`)).jobs,
    councilJobs().map((job) => job.toLowerCase()),
  );
  const PLURALS = {
    "Exec board": "exec-board",
    President: "presidents",
    "Vice president": "vice-presidents",
    Treasurer: "treasurers",
    Secretary: "secretaries",
    "Risk manager": "risk-managers",
    "Social chair": "social-chairs",
    "Recruitment chair": "recruitment-chairs",
    "Philanthropy chair": "philanthropy-chairs",
    "Scholarship chair": "scholarship-chairs",
    "New member educator": "new-member-educators",
  };
  check(
    "approval makes one channel a job and announcements, once, by their names",
    await q(
      `select type, council_job, name from chat_channels
        where chapter_id = $1 order by type desc, council_job collate "C"`,
      [COUNCIL],
    ),
    [
      ...councilJobs()
        .map((job) => ({
          type: "COUNCIL_JOB",
          council_job: job.toLowerCase(),
          name: PLURALS[job],
        }))
        .sort((a, b) => (a.council_job < b.council_job ? -1 : 1)),
      {
        type: "COUNCIL_ANNOUNCEMENTS",
        council_job: null,
        name: "announcements",
      },
    ],
  );

  // ── The people ────────────────────────────────────────────────────────────

  const NAMES = [
    "officer", // Runs the council, and is Alpha's president.
    "presA",
    "presB",
    "presZ", // President of a chapter outside the council.
    "member",
    "both", // President of Alpha, then of Beta.
    "alum",
    "stable", // Alpha's president, on the stable ring.
    "delegate", // In the council, without `council:chapters_manage`.
    "noview", // Runs the council without `members:view`.
  ];
  const U = Object.fromEntries(NAMES.map((name, i) => [name, id(`e${i}`)]));
  const nameOf = Object.fromEntries(NAMES.map((name) => [U[name], name]));
  const CHAPTER = { [A]: "A", [B]: "B", [COUNCIL]: "C" };
  for (const name of NAMES) {
    await q(
      `insert into users (id, supabase_auth_id, email, display_name) values ($1, $1, $2, $3)`,
      [U[name], `${name}@cc.test`, name],
    );
    if (name !== "stable") {
      await q(
        `insert into user_release_rings (user_id, ring) values ($1, 'beta')`,
        [U[name]],
      );
    }
  }

  const role = async (end, chapter, name, key, permissions) =>
    (
      await one(
        `insert into roles (id, chapter_id, name, system_key, permissions)
         values ($1, $2, $3, $4, $5)
         on conflict (chapter_id, name) do update set permissions = excluded.permissions
         returning id`,
        [id(end), chapter, name, key, permissions],
      )
    ).id;
  const PRES_A = await role("f1", A, "Archon", "PRESIDENT", ["*"]);
  const PRES_B = await role("f2", B, "Head", "PRESIDENT", ["*"]);
  const PRES_Z = await role("f3", Z, "Zed", "PRESIDENT", ["*"]);
  const MEMBER_A = await role("f4", A, "Bro", null, ["members:view"]);
  const ALUM_A = await role("f5", A, "Grad", "ALUMNI", ["members:view"]);
  const VP_C = await role("f6", COUNCIL, "VP", null, [
    "members:view",
    "council:chapters_manage",
  ]);
  const DELEGATE_C = await role("f7", COUNCIL, "Del", null, ["members:view"]);
  const BLIND_C = await role("f8", COUNCIL, "Blind", null, [
    "council:chapters_manage",
  ]);
  const join = (name, chapter, roles, at) =>
    q(
      `insert into members (user_id, chapter_id, role_ids, created_at) values ($1, $2, $3, $4)`,
      [U[name], chapter, roles, at],
    );
  await join("officer", COUNCIL, [VP_C], "2026-01-01");
  await join("officer", A, [PRES_A], "2025-01-01");
  await join("delegate", COUNCIL, [DELEGATE_C], "2026-01-01");
  await join("noview", COUNCIL, [BLIND_C], "2026-01-01");
  await join("presA", A, [PRES_A], "2026-01-01");
  await join("presB", B, [PRES_B], "2026-01-01");
  await join("presZ", Z, [PRES_Z], "2026-01-01");
  await join("member", A, [MEMBER_A], "2026-01-01");
  await join("alum", A, [PRES_A, ALUM_A], "2026-01-01");
  await join("stable", A, [PRES_A], "2026-01-01");
  await join("both", B, [PRES_B], "2026-01-02");
  await join("both", A, [PRES_A], "2026-01-01");
  // Joining may add a chapter's Everyone role, which can view.
  await q(`update members set role_ids = array[$2] where user_id = $1`, [
    U.noview,
    BLIND_C,
  ]);

  const link = (chapter, status) =>
    q(
      `update council_chapters set status = $3 where council_id = $1 and chapter_id = $2`,
      [COUNCIL, chapter, status],
    );
  await q(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
     values ($1, $2, 'accepted', 'council'), ($1, $3, 'proposed', 'council')`,
    [COUNCIL, A, B],
  );

  const channel = async (job) =>
    (
      await one(
        `select id from chat_channels
          where chapter_id = $1 and council_job is not distinct from $2 and type like 'COUNCIL%'`,
        [COUNCIL, job],
      )
    ).id;
  const PRES = await channel("president");
  const NEWS = await channel(null);

  const people = async (channelId) =>
    (
      await q(`select user_id, chapter_id from chat_channel_people($1)`, [
        channelId,
      ])
    )
      .map((r) => `${nameOf[r.user_id]}@${CHAPTER[r.chapter_id]}`)
      .sort();
  check(
    "accepted chapters' presidents and council officers, one seat each",
    await people(PRES),
    ["both@A", "officer@C", "presA@A"],
  );
  check("announcements hold anyone doing any job", await people(NEWS), [
    "both@A",
    "officer@C",
    "presA@A",
  ]);

  const list = async (chapter, name) =>
    (
      await q(
        `select * from shared_conversations($1, $2) order by council_job`,
        [chapter, U[name]],
      )
    ).map((r) => ({
      name: r.name,
      from: r.council_name,
      counts: [r.officers, r.council_officers, r.chapters],
      unread: Number(r.unread_count),
      latest: r.latest?.sender_name ?? null,
    }));
  const listed = async (chapter, name) =>
    (await list(chapter, name)).map((r) => r.name);
  check(
    "with one chapter and nothing said, a job isn't listed for either side",
    [await listed(A, "presA"), await listed(COUNCIL, "officer")],
    [["announcements"], ["announcements"]],
  );
  /** Runs `fn` and takes back everything it wrote. */
  const undone = async (fn) => {
    await db.exec("savepoint undone");
    try {
      return await fn();
    } finally {
      await db.exec("rollback to savepoint undone");
    }
  };
  check(
    "a chapter's officer whose role can't see members has no seat",
    await undone(async () => {
      await q(`update roles set permissions = '{}' where chapter_id = $1`, [A]);
      return people(PRES);
    }),
    ["officer@C"],
  );

  // ── What each person reads and hears ──────────────────────────────────────

  await q(
    `update council_chapters set chat_since = '2026-06-01' where council_id = $1 and status = 'accepted'`,
    [COUNCIL],
  );
  const heard = async (event) =>
    (await q(`select topic from realtime.sent where event = $1`, [event]))
      .map((r) => nameOf[r.topic.slice("inbox:".length)])
      .sort();
  const say = async (end, channelId, by, at, from, root = null) => {
    await db.exec("delete from realtime.sent");
    await q(
      `insert into chat_messages (id, channel_id, sender_id, content, created_at, from_chapter_id, thread_root_id)
       values ($1, $2, $3, 'https://x.test/a words', $4, $5, $6)`,
      [id(end), channelId, U[by], at, from, root && id(root)],
    );
    return heard("message");
  };
  check(
    "a message from before a chapter joined signals only the council",
    await say("91", PRES, "officer", "2026-05-01", COUNCIL),
    ["officer"],
  );
  check(
    "one after signals everyone",
    await say("92", PRES, "presA", "2026-06-02", A),
    ["both", "officer", "presA"],
  );
  // Twice for the reply: its own row, and the count on the message it answers.
  check(
    "a new reply in a thread from before signals only the council",
    await say("93", PRES, "officer", "2026-06-03", COUNCIL, "91"),
    ["officer", "officer"],
  );
  check(
    "no link row and no preview",
    [
      (
        await q(`select 1 from chat_message_links where channel_id = $1`, [
          PRES,
        ])
      ).length,
      (
        await q(`select 1 from chat_link_previews where channel_id = $1`, [
          PRES,
        ])
      ).length,
    ],
    [0, 0],
  );

  await db.exec("delete from realtime.sent");
  await q(
    `insert into chat_messages (id, channel_id, sender_id, content, created_at, from_chapter_id)
     values ($1, $3, $4, 'before', '2026-05-02', $5), ($2, $3, $4, 'after', '2026-06-05', $5)`,
    [id("95"), id("96"), PRES, U.officer, COUNCIL],
  );
  check(
    "one write across the day tells each person only of the rows they may read",
    Object.fromEntries(
      (await q(`select topic, payload from realtime.sent order by topic`)).map(
        (r) => [
          nameOf[r.topic.slice("inbox:".length)],
          r.payload.rows.map((row) => row.id.slice(-2)),
        ],
      ),
    ),
    { officer: ["95", "96"], presA: ["96"], both: ["96"] },
  );
  await q(`delete from chat_messages where id = any ($1)`, [
    [id("95"), id("96")],
  ]);

  const as = (userId) => q(`select set_config('t.uid', $1, true)`, [userId]);
  const readsNow = async (userId) => {
    await as(userId);
    return (
      await q(
        `select right(id::text, 2) as k from chat_messages
          where channel_id = $1 and can_read_chat_message(id) order by 1`,
        [PRES],
      )
    ).map((r) => r.k);
  };
  const reads = {};
  for (const name of NAMES) reads[name] = await readsNow(U[name]);
  check("each person reads exactly what they may", reads, {
    officer: ["91", "92", "93"],
    presA: ["92"],
    presB: [],
    presZ: [],
    member: [],
    both: ["92"],
    alum: [],
    stable: [],
    delegate: [],
    noview: [],
  });

  // ── An election, and someone removed ──────────────────────────────────────

  const place = async (name) => {
    const words = await readsNow(U[name]);
    const { reads: topic } = await one(
      `select can_read_chat_channel($1) as reads`,
      [PRES],
    );
    return { words, topic, list: await listed(A, name) };
  };
  const IN = {
    words: ["92"],
    topic: true,
    list: ["presidents", "announcements"],
  };
  const OUT = { words: [], topic: false, list: [] };
  const give = (name, role) =>
    q(
      `update members set role_ids = array[$3] where user_id = $1 and chapter_id = $2`,
      [U[name], A, role],
    );
  await undone(async () => {
    check(
      "before the election: the president is in, the member is not",
      [await place("presA"), await place("member")],
      [IN, OUT],
    );
    await give("presA", MEMBER_A);
    await give("member", PRES_A);
    check(
      "an election swaps who is in it, reads it and has it listed",
      [await people(PRES), await place("presA"), await place("member")],
      [["both@A", "member@A", "officer@C"], OUT, IN],
    );
    check(
      "and who a new message signals",
      await say("9a", PRES, "officer", "2026-06-06", COUNCIL),
      ["both", "member", "officer"],
    );
    await q(`delete from members where user_id = $1 and chapter_id = $2`, [
      U.member,
      A,
    ]);
    check(
      "someone removed from the chapter is out at once",
      [
        await people(PRES),
        await place("member"),
        await say("9b", PRES, "officer", "2026-06-07", COUNCIL),
      ],
      [["both@A", "officer@C"], OUT, ["both", "officer"]],
    );
  });

  // The seat function reads "no person" as "everyone", so an id that turned
  // out null must not be handed somebody's seat.
  await q(
    `insert into user_release_rings (user_id, ring) values ($1, 'stable'), ($2, 'stable')
           on conflict (user_id) do update set ring = excluded.ring`,
    [U.presA, U.both],
  );
  check("one person is left in the channel", await people(PRES), ["officer@C"]);
  check(
    "someone signed in with no account reads nothing",
    [
      await readsNow(id("99")),
      await one(
        `select can_read_chat_channel($1) as c, can_see_chat_presence($1) as p`,
        [PRES],
      ),
    ],
    [[], { c: false, p: false }],
  );
  check(
    "and a null person gets nothing from any function that takes one",
    [
      (await one(`select chat_channel_readable_by($1, null) as r`, [PRES])).r,
      (await q(`select 1 from chat_shared_seats(null, $1)`, [COUNCIL])).length,
      (await q(`select 1 from shared_conversations($1, null)`, [COUNCIL]))
        .length,
      (await one(`select shared_conversation_people($1, null) as p`, [PRES])).p,
      (
        await one(
          `select chat_thread_unread_count($1, null, $2, null)::int as n`,
          [id("91"), COUNCIL],
        )
      ).n,
    ],
    [false, 0, 0, null, 0],
  );
  await q(
    `update user_release_rings set ring = 'beta' where user_id = any ($1)`,
    [[U.presA, U.both]],
  );

  await q(
    `insert into chat_channels (id, chapter_id, name, type, member_ids)
     values ($1, $6, 'p', 'PUBLIC', null), ($2, $6, 'v', 'PRIVATE', $7), ($3, $6, 'r', 'ROLE_GATED', null),
            ($4, $6, 'd', 'DM', $7), ($5, $6, 'g', 'GROUP_DM', $7)`,
    [...["71", "72", "73", "74", "75"].map(id), A, [U.presA, U.member]],
  );
  await q(
    `update chat_channels set required_permissions = '{members:view}' where id = $1`,
    [id("73")],
  );
  check("a direct message's audience", await people(id("74")), [
    "member@A",
    "presA@A",
  ]);
  await q(
    `with made as (
       insert into chat_channels (name, type, seat_pair) values ('b', 'SHARED_DM', 'agree') returning id
     )
     insert into chat_channel_seats (channel_id, user_id, chapter_id)
     select made.id, s.* from made, (values ($1::uuid, $2::uuid), ($3, $4)) as s`,
    [U.presA, A, U.presZ, Z],
  );
  check(
    "the audience and the read rule agree, for every channel and person",
    await q(
      `select c.type, u.display_name
         from chat_channels c cross join users u
        where chat_channel_readable_by(c.id, u.id)
                is distinct from exists (select 1 from chat_channel_people(c.id) p where p.user_id = u.id)
           or chat_channel_readable_by(c.id, u.id)
                is distinct from exists (select 1 from chat_channel_people(c.id, u.id))`,
    ),
    [],
  );
  await q(`delete from chat_channels where type = 'SHARED_DM'`);

  // ── The list ──────────────────────────────────────────────────────────────

  check(
    "a chapter the person has no seat for lists nothing",
    [
      await list(B, "both"),
      await list(A, "member"),
      await list(Z, "presZ"),
      await list(COUNCIL, "delegate"),
      await list(Z, "presA"),
    ],
    [[], [], [], [], []],
  );
  check(
    "with one chapter: the channel something was said in, and announcements",
    await list(A, "both"),
    [
      {
        name: "presidents",
        from: "IFC",
        counts: [2, 1, 1],
        unread: 1,
        latest: "presA",
      },
      {
        name: "announcements",
        from: "IFC",
        counts: [2, 1, 1],
        unread: 0,
        latest: null,
      },
    ],
  );
  await link(B, "accepted");
  check("a chapter accepted now joins", await people(PRES), [
    "both@A",
    "officer@C",
    "presA@A",
    "presB@B",
  ]);
  check(
    "with two chapters, both jobs they both do are listed with nothing said",
    (await list(B, "presB")).map((r) => [r.name, r.counts, r.latest]),
    [
      ["presidents", [3, 1, 2], null],
      ["announcements", [3, 1, 2], null],
    ],
  );

  const seats = async (name, chapter, ids = null) =>
    q(
      `select channel ->> 'council_job' as job, council, stopped, since is null as all_of_it
         from chat_shared_seats($1, $2, $3)`,
      [U[name], chapter, ids],
    );
  check(
    "the API's seat: the right person under the right chapter",
    [
      await seats("both", A, [PRES]),
      await seats("both", B, [PRES]),
      await seats("officer", A, [PRES]),
      (await seats("officer", COUNCIL)).length,
      await seats("member", A),
      await seats("presZ", Z),
      await seats("presA", A, [id("71")]),
    ],
    [
      [{ job: "president", council: false, stopped: false, all_of_it: false }],
      [],
      [],
      12,
      [],
      [],
      [],
    ],
  );
  await q(
    `insert into chat_shared_stops (user_id, until) values ($1, now() - interval '1 day'), ($2, null)`,
    [U.presA, U.both],
  );
  check(
    "a stop counts until it ends",
    [
      (await seats("presA", A, [PRES]))[0].stopped,
      (await seats("both", A, [PRES]))[0].stopped,
    ],
    [false, true],
  );

  // ── A chapter's own functions ─────────────────────────────────────────────

  const own = async (sql, params) => (await q(sql, params)).length;
  await q(
    `insert into chat_messages (id, channel_id, sender_id, content, kind, created_at)
     values ($1, $2, $3, 'poll', 'poll', '2026-04-01')`,
    [id("97"), PRES, U.officer],
  );
  check(
    "a council's own list, latest, threads and polls leave them out",
    [
      await own(`select 1 from get_channel_unread_counts($1, $2)`, [
        COUNCIL,
        U.delegate,
      ]),
      await own(`select 1 from get_channel_latest_messages($1, $2)`, [
        COUNCIL,
        U.delegate,
      ]),
      (
        await one(
          `select read_channel_open($1, $2, $3, 50) -> 'channel' as c`,
          [U.officer, COUNCIL, PRES],
        )
      ).c,
      (
        await one(
          `select activity_card_reads($1, $2, 50, true, true) -> 'polls' as p`,
          [COUNCIL, U.officer],
        )
      ).p,
    ],
    [0, 0, null, []],
  );
  await q(`delete from chat_messages where id = $1`, [id("97")]);

  // ── Threads ───────────────────────────────────────────────────────────────

  await say("94", PRES, "presA", "2026-06-04", A, "92");
  await q(
    `insert into chat_thread_follows (thread_root_id, channel_id, user_id, state)
     select r, $3, u, 'following' from unnest($1::uuid[]) r cross join unnest($2::uuid[]) u
     on conflict do nothing`,
    [[id("91"), id("92")], [U.both, U.officer, U.member], PRES],
  );
  const unreadReplies = async (root, name, chapter) =>
    (
      await one(`select chat_thread_unread_count($1, $2, $3, null)::int as n`, [
        id(root),
        U[name],
        chapter,
      ])
    ).n;
  const threads = async (name, chapter) =>
    (
      await q(
        `select * from get_member_threads($1, $2, $3, 50) order by thread_root_id`,
        [chapter, U[name], [PRES]],
      )
    ).map((r) => [r.thread_root_id.slice(-2), Number(r.unread_count)]);
  const cards = async (name) =>
    (
      await q(
        `select * from get_followed_thread_unread($1, $2) order by thread_root_id`,
        [PRES, U[name]],
      )
    ).map((r) => [r.thread_root_id.slice(-2), Number(r.unread_count)]);
  check(
    "threads are read from the seat, whole or not at all",
    [
      await threads("both", A),
      await threads("officer", COUNCIL),
      await cards("both"),
      await cards("officer"),
    ],
    [
      [["92", 1]],
      [
        ["91", 0],
        ["92", 1],
      ],
      [["92", 1]],
      [
        ["91", 0],
        ["92", 1],
      ],
    ],
  );
  check(
    "and not under another chapter, or without a seat",
    [
      await threads("both", B),
      await threads("officer", A),
      await threads("member", A),
      await cards("member"),
      await unreadReplies("92", "both", B),
      await unreadReplies("91", "both", A),
      await unreadReplies("92", "member", A),
      await own(`select 1 from get_member_thread_channel_ids($1, $2)`, [
        COUNCIL,
        U.officer,
      ]),
    ],
    [[], [], [], [], 0, 0, 0, 0],
  );

  // ── Presence ──────────────────────────────────────────────────────────────

  await q(
    `insert into chat_channels (id, chapter_id, name, type) values ($1, $2, 'general', 'PUBLIC')`,
    [id("d1"), A],
  );
  const sees = async (name, channelId) => {
    await as(U[name]);
    return one(
      `select can_see_chat_presence($1) as presence, can_read_chat_channel($1) as reads`,
      [channelId],
    );
  };
  check(
    "who has it open is told inside a chapter and never between",
    [
      await sees("both", PRES),
      await sees("officer", PRES),
      await sees("both", id("d1")),
      await sees("presB", id("d1")),
    ],
    [
      { presence: false, reads: true },
      { presence: false, reads: true },
      { presence: true, reads: true },
      { presence: false, reads: false },
    ],
  );

  // ── Blocks ────────────────────────────────────────────────────────────────

  check(
    "a reply is unread before a block",
    await unreadReplies("92", "both", A),
    1,
  );
  await q(
    `insert into user_blocks (blocker_user_id, blocked_user_id, chapter_id) values ($1, $2, $3)`,
    [U.both, U.presA, A],
  );
  const masked = async () => [
    await unreadReplies("92", "both", A),
    (
      await one(`select shared_blockers_among($1, $2) as x`, [
        U.presA,
        [U.both, U.officer],
      ])
    ).x,
    (await list(A, "both"))
      .filter((r) => r.name === "presidents")
      .map((r) => [r.unread, r.latest]),
  ];
  check(
    "a block hides them from threads, push, unread and latest",
    await masked(),
    [0, [U.both], [[0, null]]],
  );
  const react = async (sql, params) => {
    await db.exec("delete from realtime.sent");
    await q(sql, params);
    return heard("action");
  };
  const REACT = `insert into chat_message_actions (message_id, user_id, action_type, payload) values ($1, $2, $3, '{}')`;
  check(
    "their reaction isn't signalled to whoever blocked them, and its removal is",
    [
      await react(REACT, [id("92"), U.presA, "reaction:x"]),
      await react(`delete from chat_message_actions where user_id = $1`, [
        U.presA,
      ]),
    ],
    [
      ["officer", "presA"],
      ["both", "officer", "presA"],
    ],
  );
  check(
    "a reaction in a thread from before signals only the council",
    await react(REACT, [id("93"), U.officer, "reaction:y"]),
    ["officer"],
  );
  await q(REACT, [id("92"), U.presA, "reaction:z"]);
  const hasBlocked = async (name, end) => {
    await as(U[name]);
    return (
      await one(`select chat_viewer_has_blocked($1, $2) as b`, [
        U.presA,
        id(end),
      ])
    ).b;
  };
  check(
    "the reaction policy asks the same list, and says nothing of what they can't read",
    [
      await hasBlocked("both", "92"),
      await hasBlocked("both", "91"),
      await hasBlocked("officer", "92"),
    ],
    [true, false, false],
  );

  await q(
    `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id, created_at)
           values ($1, $2, $3, now() - interval '1 day'), ($4, $2, $5, now() + interval '1 day')`,
    [A, U.both, U.presA, B, U.presB],
  );
  const blocks = async (name) =>
    (await q(`select * from my_blocks($1)`, [U[name]])).map((r) => [
      r.name,
      r.chapter_name,
    ]);
  check(
    "my_blocks: one row a person, newest first, from every chapter",
    [await blocks("both"), await blocks("presA")],
    [
      [
        ["presB", "Beta"],
        ["presA", "Alpha"],
      ],
      [],
    ],
  );
  await q(`delete from user_blocks where blocker_user_id = $1`, [U.both]);
  check("a block made inside a chapter counts here too", await masked(), [
    0,
    [U.both],
    [[0, null]],
  ]);
  await q(
    `insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2), ($2, $1)`,
    [U.both, U.presA],
  );
  await q(`select unblock_person($1, $2)`, [U.both, U.presA]);
  check(
    "unblock_person ends every block they made on that person, and no other",
    [
      await blocks("both"),
      await blocks("presA"),
      await unreadReplies("92", "both", A),
    ],
    [[["presB", "Beta"]], [["both", null]], 1],
  );
  await q(`delete from user_blocks`);
  await q(`delete from chat_member_blocks where blocker_user_id = $1`, [
    U.both,
  ]);

  // ── The people ────────────────────────────────────────────────────────────

  const roster = async (name) =>
    (
      await one(`select shared_conversation_people($1, $2) as j`, [
        PRES,
        U[name],
      ])
    ).j;
  const all = await roster("presA");
  check(
    "people: name, title, here, council",
    [
      all.people.map((p) => [p.name, p.title, p.here, p.council]),
      all.chapters.map((c) => c.name),
    ],
    [
      [
        ["both", "Archon", true, false],
        ["officer", "VP", true, true],
        ["presA", "Archon", true, false],
        ["presB", "Head", true, false],
      ],
      ["Alpha", "Beta", "IFC"],
    ],
  );
  check(
    "nobody outside is told who is in it",
    [await roster("member"), await roster("presZ"), await roster("delegate")],
    [null, null, null],
  );
  await q(
    `update council_chapters set chat_since = '2026-07-01' where chapter_id = $1`,
    [B],
  );
  await link(A, "suspended");
  check("a suspended chapter is out", await people(PRES), [
    "both@B",
    "officer@C",
    "presB@B",
  ]);
  check(
    "its past senders keep their tag, for whoever read their words",
    [
      (await roster("officer")).people
        .filter((p) => !p.here)
        .map((p) => [p.name, p.chapter_id === A, p.title]),
      (await roster("presB")).people.filter((p) => !p.here),
    ],
    [[["presA", true, null]], []],
  );
  await link(A, "accepted");
  check(
    "a chapter that comes back reads nothing from before",
    await readsNow(U.presA),
    [],
  );
  await undone(async () => {
    await say("9c", PRES, "officer", "2027-01-01", COUNCIL, "92");
    await q(`update chat_messages set mentions = array[$2::uuid] where id = $1`, [
      id("9c"),
      U.presA,
    ]);
    const mentions = async (chapter, name) =>
      (
        await one(
          `select mention_count::int as n from shared_conversations($1, $2) where channel_id = $3`,
          [chapter, U[name], PRES],
        )
      ).n;
    check(
      "a mention in a thread from before counts nothing",
      await mentions(A, "presA"),
      0,
    );
    await q(
      `update council_chapters set chat_since = '2026-06-01' where chapter_id = $1`,
      [A],
    );
    check("and one in a thread they can open counts", await mentions(A, "presA"), 1);
  });
  await undone(async () => {
    await link(B, "suspended");
    check(
      "nor does what was said before keep a job listed",
      [await listed(A, "presA"), await listed(COUNCIL, "officer")],
      [["announcements"], ["presidents", "announcements"]],
    );
  });

  // ── Which roles do a job ──────────────────────────────────────────────────

  await link(A, "suspended");
  const match = (job, roles, none) =>
    q(`select match_chapter_council_role($1, $2, $3, $4, $5)`, [
      B,
      job,
      roles,
      none,
      U.presB,
    ]);
  for (const job of ["President", "Treasurer", "Secretary", "Risk manager"]) {
    await match(job, [PRES_B], false);
  }
  check("a role matched to 4 jobs seats nobody", await people(PRES), [
    "officer@C",
  ]);
  await match("Secretary", [], true);
  check("3 is fine", await people(PRES), ["both@B", "officer@C", "presB@B"]);
  await q(
    `insert into users (id, supabase_auth_id, email, display_name)
     select ('${P.slice(0, -2)}b' || lpad(n::text, 3, '0'))::uuid, gen_random_uuid(), 'more' || n || '@cc.test', 'more'
       from generate_series(1, 9) n`,
  );
  const more = (from, to) =>
    q(
      `insert into members (user_id, chapter_id, role_ids)
       select ('${P.slice(0, -2)}b' || lpad(n::text, 3, '0'))::uuid, $1, array[$2]
         from generate_series(${from}, ${to}) n`,
      [B, PRES_B],
    );
  await more(1, 8);
  check("a role 10 people hold still seats them", await people(PRES), [
    "both@B",
    "officer@C",
    "presB@B",
  ]);
  await more(9, 9);
  check("one 11 people hold seats nobody", await people(PRES), ["officer@C"]);
  await q(`delete from users where display_name = 'more'`);

  // ── Counts and the read ───────────────────────────────────────────────────

  const TWIN = id("d2");
  await q(
    `insert into chat_channels (id, chapter_id, name, type) values ($1, $2, 'twin', 'PUBLIC')`,
    [TWIN, B],
  );
  const SAID = [
    ["1", "text", false, "officer"],
    ["2", "text", true, "officer"],
    ["3", "imported", false, "officer"],
    ["4", "text", false, "presB"],
    ["5", "text", false, "officer"],
  ];
  for (const [n, kind, deleted, by] of SAID) {
    for (const [k, channelId] of [
      ["b", PRES],
      ["d", TWIN],
    ]) {
      await q(
        `insert into chat_messages (id, channel_id, sender_id, content, kind, is_deleted, mentions, created_at)
         values ($1, $2, $3, 'x', $4, $5, $6, now() + interval '1 hour')`,
        [
          `${P.slice(0, -1)}${k}a${n}`,
          channelId,
          U[by],
          kind,
          deleted,
          [U.presB],
        ],
      );
    }
  }
  const counts = (rows) =>
    rows.map((r) => [Number(r.unread_count), Number(r.mention_count)]);
  const inList = counts(
    await q(
      `select * from shared_conversations($1, $2) where channel_id = $3`,
      [B, U.presB, PRES],
    ),
  );
  check("the counts are a chapter channel's on the same messages", inList, [
    [2, 2],
  ]);
  check(
    "whichever function counts them",
    counts(
      await q(`select * from get_channel_unread_counts($1, $2, $3)`, [
        B,
        U.presB,
        TWIN,
      ]),
    ),
    inList,
  );
  const markRead = async (name, chapter) =>
    (
      await one(
        `select mark_channel_read($1, $2, $3, now() + interval '2 hours', true) as r`,
        [chapter, U[name], PRES],
      )
    ).r;
  const [wrongChapter, first, second] = [
    await markRead("presB", A),
    await (async () => {
      await q(`delete from channel_read_receipts where channel_id = $1`, [
        PRES,
      ]);
      return markRead("presB", B);
    })(),
    await markRead("presB", B),
  ];
  check(
    "a read answers what was unread before it, for the seat's chapter only",
    [
      wrongChapter.previous,
      first.previous.unread_count,
      first.previous.channel_id === PRES,
      second.previous.unread_count,
      second.previous_error,
    ],
    [null, 2, true, 0, null],
  );
  await q(
    `insert into chat_messages (id, channel_id, sender_id, content, from_chapter_id) values ($1, $2, $3, 'x', $4)`,
    [id("98"), PRES, U.presB, B],
  );
  const weeks = async (chapter) =>
    (
      await one(
        `select chapter_weeks((now() - interval '8 days')::date, '{}') as w`,
      )
    ).w
      .filter((w) => w.chapter_id === chapter)
      .reduce((sum, w) => sum + (w.kinds.message?.times ?? 0), 0);
  // Three in the twin channel that aren't deleted or imported, and this one.
  check(
    "a message counts for the chapter it speaks for, and not for the council",
    [await weeks(B), await weeks(COUNCIL)],
    [4, 0],
  );

  // ── Reports to Frapp ──────────────────────────────────────────────────────

  const report = (end, by, about, message, chapter = null, due = "now()") =>
    q(
      `insert into chat_message_reports
         (id, chapter_id, message_id, channel_id, reporter_user_id, reported_sender_id, reported_content, reason,
          reporter_chapter_id, reported_chapter_id, mail_due_at)
       values ($1, $2, $3, $4, $5, $6, 'words', 'spam', $7, $7, ${due})`,
      [
        id(end),
        chapter,
        id(message),
        PRES,
        U[by],
        U[about],
        chapter ? null : B,
      ],
    );
  await report("81", "presB", "officer", "93");
  await report("82", "both", "officer", "93");
  await report("83", "presB", "both", "94");
  await report("84", "presB", "officer", "92", COUNCIL, "null");
  const queue = async (name, open = true, which = null) =>
    (
      await one(`select frapp_reports($1, $2, $3) as r`, [
        U[name] ?? null,
        open,
        which,
      ])
    ).r
      .map((r) => r.id.slice(-2))
      .sort();
  check(
    "a reviewer sees Frapp's reports, less any about them or on a message they reported",
    [
      await queue("delegate"),
      await queue("officer"),
      await queue("both"),
      await queue("presB"),
      await queue("nobody"),
      await queue("officer", true, id("81")),
      await queue("both", true, id("81")),
      await queue("delegate", false),
    ],
    [["81", "82", "83"], ["83"], [], [], [], [], [], []],
  );
  const [row] = (
    await one(`select frapp_reports($1, true, $2) as r`, [U.delegate, id("83")])
  ).r;
  check(
    "a report says where, who and whether they are stopped, by name",
    [
      row.words,
      row.council_name,
      row.job,
      row.person_name,
      row.reported_by_name,
      row.reported_by_chapter_name,
      row.stop,
      row.can_stop,
      row.message_gone,
    ],
    [
      "words",
      "IFC",
      "president",
      "both",
      "presB",
      "Beta",
      { until: null },
      true,
      false,
    ],
  );
  check(
    "a chapter's officers' queue can't carry Frapp's columns",
    await (async () => {
      await db.exec("savepoint s");
      try {
        await report("85", "both", "officer", "92", COUNCIL);
        return "stored";
      } catch (e) {
        return e.code;
      } finally {
        await db.exec("rollback to savepoint s");
      }
    })(),
    "23514",
  );

  const claim = async (limit, which = null) =>
    (
      await q(`select * from claim_shared_report_mail($1, $2)`, [limit, which])
    ).map((r) => [r.id.slice(-2), r.attempts]);
  check(
    "the mail owed is handed out once a try, and never for a chapter's report",
    [
      await claim(1, id("81")),
      await claim(10, id("81")),
      (await claim(10)).sort(),
      await claim(10),
    ],
    [
      [["81", 1]],
      [],
      [
        ["82", 1],
        ["83", 1],
      ],
      [],
    ],
  );
  await q(
    `update chat_message_reports set mail_due_at = now(), mail_attempts = 5 where id = $1`,
    [id("81")],
  );
  await q(
    `update chat_message_reports
        set mail_due_at = now(), status = 'reviewed', resolved_at = '2026-12-21T00:00:00Z' where id = $1`,
    [id("82")],
  );
  check(
    "a closed one says when, among the closed ones only",
    [
      (await one(`select frapp_reports($1, false) as r`, [U.delegate])).r.map(
        (r) => [r.id.slice(-2), r.closed_at.slice(0, 10)],
      ),
      await queue("delegate"),
    ],
    [[["82", "2026-12-21"]], ["81", "83"]],
  );
  const last = await claim(10);
  await q(`update chat_message_reports set mail_due_at = now() where id = $1`, [
    id("81"),
  ]);
  check(
    "six tries, and none once it is closed",
    [last, await claim(10)],
    [[["81", 6]], []],
  );
  check(
    "it says why and who for, and none of the words",
    (await db.query(`select * from claim_shared_report_mail(0)`)).fields.map(
      (f) => f.name,
    ),
    ["id", "attempts", "reason", "reporter_chapter_id", "about"],
  );

  // ── A deleted account, and what nobody may change ─────────────────────────

  await q(
    `insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2), ($2, $1)`,
    [U.presA, U.officer],
  );
  await q(`update users set deleted_at = now() where id = $1`, [U.presA]);
  check(
    "a deleted account's words lose the chapter; its stop and own blocks go, blocks on it stay",
    [
      (
        await one(`select from_chapter_id from chat_messages where id = $1`, [
          id("92"),
        ])
      ).from_chapter_id,
      await own(`select 1 from chat_shared_stops where user_id = $1`, [
        U.presA,
      ]),
      (await q(`select blocker_user_id from user_blocks`)).map(
        (r) => nameOf[r.blocker_user_id],
      ),
    ],
    [null, 0, ["officer"]],
  );
  const refused = async (set) => {
    await db.exec("savepoint s");
    try {
      await q(`update chat_channels set ${set} where id = $1`, [PRES]);
      return "stored";
    } catch (e) {
      return e.code;
    } finally {
      await db.exec("rollback to savepoint s");
    }
  };
  check(
    "nobody archives one, stores its members or changes its job to another word",
    [
      await refused("archived_at = now()"),
      await refused("member_ids = '{}'"),
      await refused("council_job = 'dj'"),
    ],
    ["23514", "23514", "23514"],
  );
  await q(`update chapters set council_verified_at = null where id = $1`, [
    COUNCIL,
  ]);
  check("a council that isn't approved seats nobody", await people(PRES), []);
} catch (e) {
  miss();
  console.log(
    `ERR   council channels\n        ↳ ${e.message} ${e.where ?? ""}`,
  );
} finally {
  await db.exec("rollback");
}
