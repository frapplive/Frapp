#!/usr/bin/env node

// Starting, asking and writing between chapters, under real concurrency (#9341).
//
// The PGlite tiers (`shared-direct-messages.mjs`, `message-requests.mjs` and
// `shared-groups.mjs` in `scripts/pglite/tiers/`) are one connection, so they
// can't see two people pressing at the same moment. Here one call runs inside an
// open transaction, the others are made meanwhile and must
// wait on it (seen in `pg_blocking_pids`, not guessed from a sleep), and once it
// commits, what each was answered is checked:
//
//   1. Two starts from both ends: one conversation, the second is given it.
//   2. Two starts by one person at a limit of one a day: the second is refused.
//   3. Eight texts at once before a reply: three land.
//   4. The third text sent twice at once: the second is answered as a
//      duplicate and not as a fourth text.
//   5. Requests: two asks, two answers, and an ask or an answer as an account or
//      a chapter is deleted. Whichever is first, the other waits, and nothing is
//      left half done, for a deleted account above all.
//   6. A start as the other account or chapter is deleted: refused, no seat left.
//   7. Two messages at once to someone who asked: one accepts it.
//   8. Letting people find you as your membership ends: nothing is left on.
//   9. Groups: two starts, two first messages, and either as an account or a
//      chapter is deleted or somebody leaves their chapter.
//  10. A conversation nobody is left in, deleted as a report on it lands or as
//      somebody gets back in: it stays.
//
// Run it against a database with every migration applied:
//   npm run check:shared-dm-race                    local Supabase (default URL)
// `DATABASE_URL` picks the database. CI runs it in the `pglite-migrations` job
// after `check:role-lock-race -- --apply-migrations`, on the same container.
//
// Fixtures are committed (the point is separate transactions) and deleted at
// the end.

import { randomUUID } from "node:crypto";

import { connect, pidOf, waitsOn } from "./connections.mjs";

const admin = await connect();
const failures = [];
const made = { users: [], chapters: [], school: randomUUID() };

/** A checked chapter and one officer of it. Presidents reach each other. */
async function officer(role) {
  const who = { user: randomUUID(), chapter: randomUUID() };
  const roleId = randomUUID();
  made.users.push(who.user);
  made.chapters.push(who.chapter);
  await admin.query(
    `insert into chapters (id, name, university) values ($1, 'Race 9341', 'U')`,
    [who.chapter],
  );
  await admin.query(
    `insert into school_chapters (school_id, chapter_id, status) values ($1, $2, 'active')`,
    [made.school, who.chapter],
  );
  await admin.query(
    `select * from check_school_chapter($1, $2, 'Race 9341', null, null)`,
    [made.school, who.chapter],
  );
  await admin.query(
    `insert into users (id, supabase_auth_id, email) values ($1, gen_random_uuid(), $2)`,
    [who.user, `race-9341-${who.user}@x.test`],
  );
  await admin.query(
    `insert into user_release_rings (user_id, ring) values ($1, 'beta')
     on conflict (user_id) do update set ring = excluded.ring`,
    [who.user],
  );
  await admin.query(
    `insert into roles (id, chapter_id, name, system_key, permissions) values ($1, $2, $3, $4, $5)`,
    [
      roleId,
      who.chapter,
      role,
      role === "President" ? "PRESIDENT" : null,
      role === "President" ? ["*"] : ["members:view"],
    ],
  );
  await admin.query(
    `insert into members (user_id, chapter_id, role_ids, created_at) values ($1, $2, $3, '2026-01-01')`,
    [who.user, who.chapter, [roleId]],
  );
  // Joining may add the chapter's Everyone role, so the role is set again.
  await admin.query(
    `update members set role_ids = $3 where user_id = $1 and chapter_id = $2`,
    [who.user, who.chapter, [roleId]],
  );
  return who;
}
const president = () => officer("President");

/** Two officers with different jobs, who have to ask each other. */
const strangers = async () => [
  await officer("Social chair"),
  await officer("Secretary"),
];

const start = async (c, from, to, limit = 20) =>
  (
    await c.query(`select start_shared_dm($1, $2, $3, $4, $5, 24) as r`, [
      from.user,
      from.chapter,
      to.user,
      to.chapter,
      limit,
    ])
  ).rows[0].r;

const startGroup = async (c, from, people, limit = 20) =>
  (
    await c.query(
      `select start_shared_group($1, $2, $3, $4, 'Group', 19, $5, 24) as r`,
      [
        from.user,
        from.chapter,
        people.map((p) => p.user),
        people.map((p) => p.chapter),
        limit,
      ],
    )
  ).rows[0].r;

const send = (c, channel, by, clientId = null) =>
  c.query(
    `insert into chat_messages (channel_id, sender_id, from_chapter_id, content, client_message_id)
     values ($1, $2, $3, 'x', $4)`,
    [channel, by.user, by.chapter, clientId],
  );

/**
 * Hold `first` open on one connection, make every call of `rest` on its own,
 * check each one waits, commit, and hand what `first` answered and what each of
 * the rest answered (or its error's code) to `verify`, which returns what is
 * wrong or null.
 */
async function overlap(name, first, rest, verify) {
  const holder = await connect();
  const others = await Promise.all(rest.map(connect));
  const problems = [];
  try {
    const pids = await Promise.all([holder, ...others].map(pidOf));
    await holder.query("begin");
    const held = await first(holder);
    const calls = rest.map((call, i) => call(others[i]));
    // Attach the handlers now, so a rejection while we poll isn't unhandled.
    const answers = calls.map((call) =>
      call.then(
        (r) => r,
        (e) => e.code ?? e.message,
      ),
    );
    for (const [i, call] of calls.entries()) {
      // Behind a row lock, a later caller waits on the one ahead of it.
      if (!(await waitsOn(admin, pids[i + 1], pids, call))) {
        problems.push(`call ${i + 2} did not wait`);
      }
    }
    await holder.query("commit");
    const wrong = await verify(held, await Promise.all(answers));
    if (wrong) problems.push(wrong);
  } catch (e) {
    problems.push(`${e.code ?? ""} ${e.message}`);
    await holder.query("rollback").catch(() => {});
  } finally {
    await Promise.all([holder, ...others].map((c) => c.end()));
  }
  console.log(`${problems.length ? "FAIL" : "OK  "}  ${name}`);
  for (const p of problems) console.log(`        ↳ ${p}`);
  failures.push(...problems);
}

const ask = async (c, from, to, clientId = randomUUID(), perDay = 10) =>
  (
    await c.query(
      `select send_shared_request($1, $2, $3, $4, 'hello', $5, 20, 24, $6, 30, 3) as r`,
      [from.user, from.chapter, to.user, to.chapter, clientId, perDay],
    )
  ).rows[0].r;
const accept = async (c, who, id) =>
  (
    await c.query(`select accept_shared_request($1, $2, $3) as r`, [
      who.user,
      who.chapter,
      id,
    ])
  ).rows[0].r;
const decline = async (c, who, id, block = false) =>
  (
    await c.query(`select decline_shared_request($1, $2, $3, $4) as r`, [
      who.user,
      who.chapter,
      id,
      block,
    ])
  ).rows[0].r;
const wrote = async (c, who, channel) =>
  (
    await c.query(`select accept_request_by_writing($1, $2) as r`, [
      who.user,
      channel,
    ])
  ).rows[0].r;
const deleteAccount = async (c, who) => {
  await c.query(`select anonymize_user($1)`, [who.user]);
  return "deleted";
};
const deleteChapter = async (c, who) => {
  await c.query(`delete from chapters where id = $1`, [who.chapter]);
  return "deleted";
};
const leaveChapter = async (c, who) =>
  (
    await c.query(`delete from members where user_id = $1 and chapter_id = $2`, [
      who.user,
      who.chapter,
    ])
  ).rowCount;
/** How many of these have a place in a group, and how many of those opened. */
const placesOf = async (people) =>
  (
    await admin.query(
      `select count(*)::int as places, count(s.opened_at)::int as opened,
              (select count(distinct s2.channel_id)::int from chat_channel_seats s2
                where s2.user_id = any ($1)) as groups
         from chat_channel_seats s where s.user_id = any ($1)`,
      [people.map((p) => p.user)],
    )
  ).rows[0];
/** What two people are left with: the request, whose seats, and the words. */
const between = async (a, b) => {
  const pair = [[a.user, b.user]];
  const { rows: requests } = await admin.query(
    `select state, channel_id is not null as talking, from_chapter_id is not null as there
       from chat_message_requests where from_user_id = any ($1) and to_user_id = any ($1)`,
    pair,
  );
  const { rows: seats } = await admin.query(
    `select case when user_id = $2 then 'first' else 'second' end as who
       from chat_channel_seats where user_id = any ($1) order by 1`,
    [...pair, a.user],
  );
  const { rows: words } = await admin.query(
    `select 1 from chat_messages where sender_id = any ($1)`,
    pair,
  );
  return {
    request: requests.map((r) => [r.state, r.talking, r.there].join(" ")).join(),
    seats: seats.map((s) => s.who).join(),
    words: words.length,
  };
};
/** What is wrong when what happened isn't what should have. */
const differs = (got, want) =>
  JSON.stringify(got) === JSON.stringify(want)
    ? null
    : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`;

const landed = async (channel) =>
  (
    await admin.query(
      `select count(*)::int as n from chat_messages where channel_id = $1`,
      [channel],
    )
  ).rows[0].n;

try {
  console.log("\n=== Starting and writing between chapters, at once (#9341) ===");
  await admin.query(
    `insert into schools (id, name, short_name) values ($1, 'Race 9341', 'R9341')`,
    [made.school],
  );
  const [a, b, c, d] = [
    await president(),
    await president(),
    await president(),
    await president(),
  ];

  await overlap(
    "1. started from both ends, it is one conversation",
    (x) => start(x, a, b),
    [(x) => start(x, b, a)],
    (one, [two]) =>
      one.created && two.created === false && two.channel_id === one.channel_id
        ? null
        : `answered ${JSON.stringify([one, two])}`,
  );

  await overlap(
    "2. one a day, asked twice by one person: the second is refused",
    (x) => start(x, c, a, 1),
    [(x) => start(x, c, b, 1)],
    (one, [two]) =>
      one.created && two.refused === "daily_limit"
        ? null
        : `answered ${JSON.stringify([one, two])}`,
  );

  const { channel_id: texts } = await start(admin, d, a);
  await overlap(
    "3. eight texts at once before a reply: three land",
    (x) => send(x, texts, d),
    Array.from({ length: 7 }, () => (x) => send(x, texts, d)),
    async (_, answers) => {
      const refused = answers.filter((r) => r === "FR002").length;
      const n = await landed(texts);
      return n === 3 && refused === 5 ? null : `${n} landed, ${refused} refused`;
    },
  );

  const { channel_id: retried } = await start(admin, d, b);
  await send(admin, retried, d);
  await send(admin, retried, d);
  await overlap(
    "4. the third text sent twice at once: a duplicate, not a fourth",
    (x) => send(x, retried, d, "third"),
    [(x) => send(x, retried, d, "third")],
    async (_, [again]) => {
      const n = await landed(retried);
      return n === 3 && again === "23505" ? null : `${n} landed, answered ${again}`;
    },
  );

  const TALKING = {
    request: "accepted true true",
    seats: "first,second",
    words: 1,
  };
  const DECLINED = { request: "declined false true", seats: "", words: 0 };
  const NOTHING = { request: "", seats: "", words: 0 };
  /**
   * One race between two people with a request between them, or with none yet.
   * `end` answers what both were told, and the last argument is what they are
   * left with.
   */
  const race = async (name, asked, first, second, end, left) => {
    const [x, y] = await strangers();
    const id = asked ? (await ask(admin, x, y)).request_id : null;
    await overlap(
      `5. ${name}`,
      (h) => first(h, x, y, id),
      [(o) => second(o, x, y, id)],
      async (one, [two]) =>
        differs([...end(one, two), await between(x, y)], [
          ...end.want,
          left,
        ]),
    );
  };
  const told = (read, want) => Object.assign(read, { want });

  await race(
    "each asks the other: the second accepts the first",
    false,
    (h, x, y) => ask(h, x, y),
    (o, x, y) => ask(o, y, x),
    told((one, two) => [one.created, two.accepted], [true, true]),
    TALKING,
  );
  const sameSend = randomUUID();
  await race(
    "the same ask sent twice is one request",
    false,
    (h, x, y) => ask(h, x, y, sameSend),
    (o, x, y) => ask(o, x, y, sameSend),
    told(
      (one, two) => [one.request_id === two.request_id, two.created],
      [true, false],
    ),
    { request: "waiting false true", seats: "", words: 0 },
  );
  const elsewhere = await officer("Secretary");
  await race(
    "one a day, asked twice at once: the second is refused",
    false,
    (h, x, y) => ask(h, x, y, randomUUID(), 1),
    (o, x) => ask(o, x, elsewhere, randomUUID(), 1),
    told((one, two) => [one.created, two.refused], [true, "request_daily_limit"]),
    { request: "waiting false true", seats: "", words: 0 },
  );
  await race(
    "accepted, then declined",
    true,
    (h, x, y, id) => accept(h, y, id),
    (o, x, y, id) => decline(o, y, id, true),
    told((one, two) => [one.accepted, two], [true, false]),
    TALKING,
  );
  await race(
    "declined, then accepted",
    true,
    (h, x, y, id) => decline(h, y, id, true),
    (o, x, y, id) => accept(o, y, id),
    told((one, two) => [one, two], [true, null]),
    DECLINED,
  );
  await race(
    "accepted on two devices",
    true,
    (h, x, y, id) => accept(h, y, id),
    (o, x, y, id) => accept(o, y, id),
    told(
      (one, two) => [one.channel_id === two.channel_id, two.accepted],
      [true, false],
    ),
    TALKING,
  );
  await race(
    "accepted, and written to from New message",
    true,
    (h, x, y, id) => accept(h, y, id),
    (o, x, y) => start(o, y, x),
    told(
      (one, two) => [one.channel_id === two.channel_id, two.accepted],
      [true, false],
    ),
    TALKING,
  );
  await race(
    "asked, then the other account is deleted",
    false,
    (h, x, y) => ask(h, x, y),
    (o, x, y) => deleteAccount(o, y),
    told((one, two) => [one.created, two], [true, "deleted"]),
    NOTHING,
  );
  await race(
    "the other account is deleted, then asked",
    false,
    (h, x, y) => deleteAccount(h, y),
    (o, x, y) => ask(o, x, y),
    told((one, two) => [two.refused], ["not_found"]),
    NOTHING,
  );
  await race(
    "the other chapter is deleted, then asked",
    false,
    (h, x, y) => deleteChapter(h, y),
    (o, x, y) => ask(o, x, y),
    told((one, two) => [two.refused], ["not_found"]),
    NOTHING,
  );
  await race(
    "accepted, then the sender's account is deleted",
    true,
    (h, x, y, id) => accept(h, y, id),
    (o, x) => deleteAccount(o, x),
    told((one, two) => [one.accepted, two], [true, "deleted"]),
    { request: "", seats: "second", words: 1 },
  );
  await race(
    "the sender's account is deleted, then accepted",
    true,
    (h, x) => deleteAccount(h, x),
    (o, x, y, id) => accept(o, y, id),
    told((one, two) => [two], [null]),
    NOTHING,
  );
  await race(
    "the sender's account is deleted, then declined with a block",
    true,
    (h, x) => deleteAccount(h, x),
    (o, x, y, id) => decline(o, y, id, true),
    told((one, two) => [two], [false]),
    NOTHING,
  );
  await race(
    "accepted, then the sender's chapter is deleted",
    true,
    (h, x, y, id) => accept(h, y, id),
    (o, x) => deleteChapter(o, x),
    told((one, two) => [one.accepted, two], [true, "deleted"]),
    { ...TALKING, request: "accepted true false" },
  );
  await race(
    "the sender's chapter is deleted, then accepted",
    true,
    (h, x) => deleteChapter(h, x),
    (o, x, y, id) => accept(o, y, id),
    told((one, two) => [two], [null]),
    { request: "waiting false false", seats: "", words: 0 },
  );

  for (const [what, remove] of [
    ["account", deleteAccount],
    ["chapter", deleteChapter],
  ]) {
    const [x, y] = [await president(), await president()];
    await overlap(
      `6. started as the other ${what} is deleted: refused, and no seat is left`,
      (h) => remove(h, y),
      [(o) => start(o, x, y)],
      async (_, [two]) =>
        differs([two.refused, await between(x, y)], ["not_found", NOTHING]),
    );
  }

  {
    // Opened while the two had the same job, and written in after one of them
    // had to ask.
    const [x, y] = [await officer("Secretary"), await officer("Secretary")];
    const { channel_id: channel } = await start(admin, y, x);
    await admin.query(
      `update roles set name = 'Social chair' where chapter_id = $1 and name = 'Secretary'`,
      [x.chapter],
    );
    await ask(admin, x, y);
    await send(admin, channel, y);
    await overlap(
      "7. two messages at once to someone who asked: one accepts it",
      (h) => wrote(h, y, channel),
      [(o) => wrote(o, y, channel)],
      async (one, [two]) =>
        differs([one, two, await between(x, y)], [
          true,
          false,
          { ...TALKING, words: 2 },
        ]),
    );
  }
  {
    const turnOn = async (c, who) =>
      (
        await c.query(`select findable from set_chat_findable($1, $2, true)`, [
          who.user,
          who.chapter,
        ])
      ).rows.map((r) => r.findable);
    const left = async (who) =>
      (
        await admin.query(
          `select 1 from chat_findable_members where user_id = $1`,
          [who.user],
        )
      ).rowCount;
    const x = await president();
    await overlap(
      "8. let people find them as they leave: no such setting, and nothing is on",
      (h) => leaveChapter(h, x),
      [(o) => turnOn(o, x)],
      async (one, [two]) => differs([one, two, await left(x)], [1, [], 0]),
    );
    const y = await president();
    await overlap(
      "8. left as they let people find them: it goes with them",
      (h) => turnOn(h, y),
      [(o) => leaveChapter(o, y)],
      async (one, [two]) => differs([one, two, await left(y)], [[true], 1, 0]),
    );
  }

  /**
   * One race over a group of three, one of whom starts it. `ready` makes it
   * first and hands over its channel; `end` reads what both were told, and
   * `left` is the places the three have after.
   */
  const inGroup = async (name, ready, first, second, end, left) => {
    const three = [await president(), await president(), await president()];
    const channel = ready
      ? (await startGroup(admin, three[0], three.slice(1))).channel_id
      : null;
    await overlap(
      `9. ${name}`,
      (h) => first(h, three, channel),
      [(o) => second(o, three, channel)],
      async (one, [two]) =>
        differs([...end(one, two), await placesOf(three)], [...end.want, left]),
    );
  };
  const make = (c, [x, y, z]) => startGroup(c, x, [y, z]);
  const say = async (c, [x], channel) => {
    await send(c, channel, x);
    return "sent";
  };
  const both = (...want) => told((one, two) => [one, two], want);
  const NO_GROUP = { places: 0, opened: 0, groups: 0 };
  const UNSAID = { places: 3, opened: 1, groups: 1 };

  await inGroup(
    "the same people twice are one group",
    false,
    make,
    (o, [x, y, z]) => startGroup(o, x, [z, y]),
    told(
      (one, two) => [one.created, two.created, one.channel_id === two.channel_id],
      [true, false, true],
    ),
    UNSAID,
  );
  await inGroup(
    "one a day, started twice at once: the second is refused",
    false,
    (h, [x, y, z]) => startGroup(h, x, [y, z], 1),
    (o, [x, y]) => startGroup(o, x, [y, a], 1),
    told((one, two) => [one.created, two.refused], [true, "daily_limit"]),
    UNSAID,
  );
  await inGroup(
    "the first message sent twice at once: both land, and it opens once",
    true,
    say,
    say,
    both("sent", "sent"),
    { places: 3, opened: 3, groups: 1 },
  );
  // A place goes with an account or a membership. A deleted chapter's stays under
  // its name with nobody in it. Either way what is left is still two chapters,
  // and the first words go to them.
  for (const [what, remove, answer, places] of [
    ["account", deleteAccount, "deleted", 2],
    ["chapter", deleteChapter, "deleted", 3],
    ["membership", leaveChapter, 1, 2],
  ]) {
    const unsaid = { places, opened: 1, groups: 1 };
    await inGroup(
      `started as somebody's ${what} is deleted: refused, and no place is left`,
      false,
      (h, [, y]) => remove(h, y),
      make,
      told((one, two) => [one, two.refused], [answer, "not_found"]),
      NO_GROUP,
    );
    await inGroup(
      `somebody's ${what} is deleted as it is started: ${places} places are left`,
      false,
      make,
      (o, [, y]) => remove(o, y),
      told((one, two) => [one.created, two], [true, answer]),
      unsaid,
    );
    await inGroup(
      `the first message as somebody's ${what} is deleted`,
      true,
      (h, [, y]) => remove(h, y),
      say,
      both(answer, "sent"),
      { places, opened: 2, groups: 1 },
    );
    await inGroup(
      `somebody's ${what} is deleted as the first message lands`,
      true,
      say,
      (o, [, y]) => remove(o, y),
      both("sent", answer),
      { places, opened: places, groups: 1 },
    );
  }
  for (const [first, second, removals] of [
    ["account", "old chapter", [deleteAccount, deleteChapter]],
    ["old chapter", "account", [deleteChapter, deleteAccount]],
  ]) {
    await inGroup(
      `somebody wrote and left, and their ${first} then their ${second} is deleted: no place comes back`,
      true,
      async (h, three, channel) => {
        await send(admin, channel, three[0]);
        await send(admin, channel, three[1]);
        await leaveChapter(admin, three[1]);
        return removals[0](h, three[1]);
      },
      (o, [, y]) => removals[1](o, y),
      both("deleted", "deleted"),
      { places: 2, opened: 2, groups: 1 },
    );
  }

  for (const [what, keep] of [
    [
      "a report on it lands",
      (c, [x, y], channel) =>
        c.query(
          `insert into chat_message_reports (channel_id, reporter_user_id, reported_sender_id, reason)
           values ($1, $2, $3, 'spam')`,
          [channel, x.user, y.user],
        ),
    ],
    [
      "somebody gets back in",
      async (c, [x], channel) => {
        // What writing in it holds, so the delete has something to wait on.
        await c.query(`select 1 from chat_channels where id = $1 for key share`, [channel]);
        await c.query(
          `insert into members (user_id, chapter_id, role_ids)
           select $1, $2, array[id] from roles where chapter_id = $2 and name = 'President'`,
          [x.user, x.chapter],
        );
      },
    ],
  ]) {
    const two = [await president(), await president()];
    const { channel_id: channel } = await start(admin, two[0], two[1]);
    for (const who of two) await leaveChapter(admin, who);
    // Two years ago, so the job finds it whatever else is in this database.
    await admin.query(
      `insert into ended_shared_conversations (channel_id, ended_at) values ($1, now() - interval '2 years')`,
      [channel],
    );
    await overlap(
      `10. a conversation nobody is left in is deleted as ${what}: it stays`,
      (h) => keep(h, two, channel),
      [
        async (o) =>
          (await o.query(`select delete_ended_shared_conversation($1) as r`, [channel])).rows[0].r,
      ],
      async (_, [gone]) => {
        const { rowCount } = await admin.query(`select 1 from chat_channels where id = $1`, [channel]);
        return differs([gone, rowCount], [false, 1]);
      },
    );
    await admin.query(`delete from ended_shared_conversations where channel_id = $1`, [channel]);
    await admin.query(`delete from chat_message_reports where reporter_user_id = $1`, [two[0].user]);
    await admin.query(`delete from chat_channels where id = $1`, [channel]);
  }
} catch (e) {
  failures.push(String(e?.message ?? e));
  console.error(`ERROR ${e?.message ?? e}`);
} finally {
  for (const [sql, param] of [
    // By seat as well: nobody started one that came of a request, and a deleted
    // account has no seat.
    [
      `delete from chat_channels c where c.type in ('SHARED_DM', 'SHARED_GROUP')
          and (c.created_by = any ($1)
            or exists (select 1 from chat_messages m where m.channel_id = c.id and m.sender_id = any ($1))
            or exists (select 1 from chat_channel_seats s where s.channel_id = c.id and s.user_id = any ($1)))`,
      made.users,
    ],
    [`delete from chapters where id = any ($1)`, made.chapters],
    [`delete from users where id = any ($1)`, made.users],
    [`delete from schools where id = $1`, made.school],
  ]) {
    await admin
      .query(sql, [param])
      .catch((e) => {
        failures.push(e.message);
        console.error(`cleanup: ${e.message}`);
      });
  }
  await admin.end();
}

if (failures.length) {
  console.error(`\nFAILED: ${failures.length} problem(s).`);
  process.exit(1);
}
console.log("\nOK — every overlap waited and ended right.");
