#!/usr/bin/env node

// Starting and writing between chapters, under real concurrency (#9341).
//
// The PGlite tier (`scripts/pglite/tiers/shared-direct-messages.mjs`) is one
// connection, so it can't see two people pressing at the same moment. Here one
// call runs inside an open transaction, the others are made meanwhile and must
// wait on it (seen in `pg_blocking_pids`, not guessed from a sleep), and once it
// commits, what each was answered is checked:
//
//   1. Two starts from both ends: one conversation, the second is given it.
//   2. Two starts by one person at a limit of one a day: the second is refused.
//   3. Eight texts at once before a reply: three land.
//   4. The third text sent twice at once: the second is answered as a
//      duplicate and not as a fourth text.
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

/** A checked chapter and its president, who anyone else's president reaches. */
async function president() {
  const who = { user: randomUUID(), chapter: randomUUID() };
  const role = randomUUID();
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
    `insert into roles (id, chapter_id, name, system_key, permissions) values ($1, $2, 'Head', 'PRESIDENT', '{*}')`,
    [role, who.chapter],
  );
  await admin.query(
    `insert into members (user_id, chapter_id, role_ids, created_at) values ($1, $2, $3, '2026-01-01')`,
    [who.user, who.chapter, [role]],
  );
  return who;
}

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
} catch (e) {
  failures.push(String(e?.message ?? e));
  console.error(`ERROR ${e?.message ?? e}`);
} finally {
  for (const [sql, param] of [
    [`delete from chat_channels where type = 'SHARED_DM' and created_by = any ($1)`, made.users],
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
