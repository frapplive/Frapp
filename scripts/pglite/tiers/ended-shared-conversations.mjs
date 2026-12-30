import { db, miss } from "../harness.mjs";
import { call, callable, check, one, q, rows, schoolOf, undone } from "../school-people.mjs";

// ─── Functional: a conversation between chapters nobody can open ────────────
// (delete_ended_shared_conversations.sql)
//
// `spec/behavior/chat/between-chapters.md` § When someone leaves or changes, on
// the two functions the daily job calls:
//
//   - one person left keeps it; nobody left starts a year, and somebody getting
//     back in ends it;
//   - what goes with it, and that the two can write again afterwards;
//   - an open report keeps it, and so do files a report still holds;
//   - that it is answered until its files are gone, a few at a time;
//   - who may call what.
console.log("\n=== Functional: conversations between chapters nobody can open ===");

const id = (end) => `c9443000-0000-4000-8000-${String(end).padStart(12, "0")}`;

try {
  await db.exec("begin");

  const { next, school, chapter, council, join, leave, person } = schoolOf(id);
  const TECH = await school("Test Tech", "TT");
  const A = await chapter("Alpha", TECH);
  const B = await chapter("Beta", TECH);
  const D = await chapter("Delta", TECH);

  const ann = await person("Ann", A, "Exec board", "Member");
  const cam = await person("Cam", A, "Exec board", "Member");
  const bo = await person("Bo", B, "Exec board", "Member");
  const dee = await person("Dee", D, "Exec board", "Member");
  const eve = await person("Eve", B, "Exec board", "Member");
  const sue = await person("Sue", B, "Secretary", "Member");

  const direct = async (from, to) =>
    call("start_shared_dm", from.user, from.c, to.user, to.c, 20, 24);
  const group = async (from, ...people) =>
    (
      await call(
        "start_shared_group",
        from.user,
        from.c,
        people.map((p) => p.user),
        people.map((p) => p.c),
        "group-dm-1",
        19,
        5,
        24,
      )
    ).channel_id;
  const say = async (channel, who, words = "hi") => {
    const message = next();
    await q(
      `insert into chat_messages (id, channel_id, sender_id, from_chapter_id, content, kind, metadata)
       values ($1, $2, $3, $4, $5, 'text', '{}')`,
      [message, channel, who.user, who.c, words],
    );
    return message;
  };
  const report = async (channel, who, about, more = {}) => {
    const r = next();
    await q(
      `insert into chat_message_reports (id, channel_id, reporter_user_id, reported_sender_id, reason,
                                         reported_content, status, reported_attachments, resolved_at)
       values ($1, $2, $3, $4, 'spam', 'the words', $5, $6, case when $5 <> 'open' then now() end)`,
      [r, channel, who.user, about.user, more.status ?? "open", JSON.stringify(more.files ?? [])],
    );
    return r;
  };

  /** One day's run. Answers which of this tier's conversations it answers. */
  const run = async (limit = 100) =>
    (await rows("delete_ended_shared_conversations", limit)).map(
      (r) => r.delete_ended_shared_conversations,
    );
  const forget = (channel) => call("forget_ended_shared_conversation", channel);
  /** As though that much time had gone by since the job first found nobody. */
  const later = (much) =>
    q(`update ended_shared_conversations set ended_at = ended_at - $1::interval`, [much]);
  const there = async (channel) =>
    (await one(`select count(*)::int as n from chat_channels where id = $1`, [channel])).n === 1;
  /** `null` while somebody can open it, else whether its year has just started. */
  const ended = async (channel) =>
    (
      await one(`select ended_at = now() as fresh from ended_shared_conversations where channel_id = $1`, [
        channel,
      ])
    )?.fresh ?? null;

  // ── The year ──────────────────────────────────────────────────────────────

  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await say(dm, ann);
    await leave(ann);
    await run();
    await later("5 years");
    check(
      "one person who can still open it keeps it, however long ago the other left",
      [await run(), await ended(dm), await there(dm)],
      [[], null, true],
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    const kept = (await direct(cam, bo)).channel_id;
    const message = await say(dm, ann);
    await leave(ann);
    await leave(bo);
    const seen = [];
    seen.push([await run(), await ended(dm), await there(dm)]);
    await later("364 days");
    seen.push([await run(), await ended(dm), await there(dm)]);
    await later("2 days");
    seen.push([await run(), await there(dm), await there(kept)]);
    const { left } = await one(
      `select (select count(*) from chat_messages where id = $1)
            + (select count(*) from chat_channel_seats where channel_id = $2)
            + (select count(*) from channel_read_receipts where channel_id = $2) as left`,
      [message, dm],
    );
    seen.push(Number(left));
    check(
      "nobody left starts a year, and only then it goes, with what is in it",
      seen,
      [[[], true, true], [[], false, true], [[dm], false, true], 0],
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await leave(ann);
    await leave(bo);
    const seen = [[await run(), await ended(dm)]];
    await later("364 days");
    await join(bo, "Member");
    seen.push([await run(), await ended(dm)]);
    await leave(bo);
    seen.push([await run(), await ended(dm)]);
    await later("364 days");
    seen.push([await run(), await there(dm)]);
    check(
      "somebody who can open it again in time keeps it, and the year starts over after them",
      seen,
      [
        [[], true],
        [[], null],
        [[], true],
        [[], true],
      ],
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await leave(ann);
    await leave(bo);
    await run();
    await later("2 years");
    await join(bo, "Member");
    check(
      "back after the year but before the job ran is still in time",
      [await run(), await ended(dm), await there(dm)],
      [[], null, true],
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await q(`select anonymize_user($1)`, [ann.user]);
    await q(`delete from chapters where id = $1`, [B]);
    await run();
    await later("1 year");
    check("a deleted account and a deleted chapter end it too", [await run(), await there(dm)], [
      [dm],
      false,
    ]);
  });

  // ── Groups ────────────────────────────────────────────────────────────────

  await undone(async () => {
    await q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [
      dee.user,
      ann.user,
    ]);
    const some = await group(ann, bo, dee);
    const shut = await group(ann, bo, eve, dee);
    for (const channel of [some, shut]) await say(channel, ann);
    await leave(ann);
    await call("leave_shared_group", shut, bo.c, bo.user);
    await call("leave_shared_group", shut, eve.c, eve.user);
    await run();
    await later("1 year");
    check(
      "a group goes when everyone in it left or never saw it, and one person in it keeps it",
      [await run(), await there(some), await there(shut)],
      [[shut], true, false],
    );
  });
  await undone(async () => {
    const others = async () =>
      (await q(`select 1 from chat_channels where type not in ('SHARED_DM', 'SHARED_GROUP')`)).length;
    await council("IFC", TECH);
    await q(`insert into chat_channels (chapter_id, name, type) values ($1, 'old', 'PUBLIC')`, [A]);
    const before = await others();
    await run();
    await later("1 year");
    await run();
    check(
      "no other kind of channel is ever looked at",
      [
        (await q(`select channel_id from ended_shared_conversations`)).length,
        await others(),
      ],
      [0, before],
    );
  });

  // ── Afterwards ────────────────────────────────────────────────────────────

  await undone(async () => {
    const ask = (words) =>
      call(
        "send_shared_request",
        ...[ann.user, ann.c, sue.user, sue.c, words, next()],
        ...[20, 24, 10, 30, 10],
      );
    const { request_id: first } = await ask("Hello");
    const { channel_id: dm } = await call("accept_shared_request", sue.user, sue.c, first);
    await leave(ann);
    await leave(sue);
    await run();
    await later("1 year");
    const gone = await run();
    await join(ann, "Exec board", "Member");
    await join(sue, "Secretary", "Member");
    const { created, request_id: second } = await ask("Me again");
    const { channel_id: other } = await call("accept_shared_request", sue.user, sue.c, second);
    check(
      "the request that made it goes with it, so the two can ask again and write",
      [gone, created, second !== first, other !== dm, await there(other)],
      [[dm], true, true, true, true],
    );
  });

  // ── Reports ───────────────────────────────────────────────────────────────

  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await say(dm, ann);
    const r = await report(dm, bo, ann);
    await leave(ann);
    await leave(bo);
    await run();
    await later("3 years");
    const open = [await run(), await there(dm)];
    await q(`update chat_message_reports set status = 'actioned', resolved_at = now() where id = $1`, [r]);
    const closed = [await run(), await there(dm)];
    check("an open report keeps it, and closing the report lets it go", [open, closed], [
      [[], true],
      [[dm], false],
    ]);
    check(
      "the closed report keeps its own words",
      await one(`select reported_content as words, channel_id from chat_message_reports where id = $1`, [r]),
      { words: "the words", channel_id: null },
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    const r = await report(dm, bo, ann, {
      status: "dismissed",
      files: [{ bucket: "chat", storage_path: `shared/${dm}/${ann.user}/a.png` }],
    });
    await leave(ann);
    await leave(bo);
    await run();
    await later("1 year");
    const held = await run();
    await q(`update chat_message_reports set evidence_released_at = now() where id = $1`, [r]);
    check("files a closed report still holds keep it until they are let go", [held, await run()], [[], [dm]]);
  });

  // ── The files ─────────────────────────────────────────────────────────────

  await undone(async () => {
    const pairs = [];
    for (const [x, y] of [
      [ann, bo],
      [ann, dee],
      [cam, bo],
    ])
      pairs.push((await direct(x, y)).channel_id);
    for (const who of [ann, cam, bo, dee]) await leave(who);
    await run();
    await later("1 year");
    const sorted = [...pairs].sort();
    const seen = [];
    const first = await run(2);
    seen.push(first.length, JSON.stringify(first) === JSON.stringify(sorted.slice(0, 2)));
    await forget(sorted[2]);
    await forget(first[0]);
    seen.push((await run(2)).length === 2 && !(await run(2)).includes(first[0]));
    for (const channel of pairs) await forget(channel);
    seen.push(await run(), (await q(`select 1 from ended_shared_conversations`)).length);
    check(
      "a few go at a time, each is answered until its files are gone, and one still waiting can't be forgotten",
      seen,
      [2, true, true, [], 0],
    );
  });

  // ── Who may ───────────────────────────────────────────────────────────────

  const CALLED = ["delete_ended_shared_conversations", "forget_ended_shared_conversation"];
  const ALL = [...CALLED, "shared_conversation_is_due", "shared_conversation_is_read"];
  check(
    "the API calls these two, and no client calls any or reads the table",
    [
      await callable("service_role", ALL),
      await callable("authenticated", ALL),
      await callable("anon", ALL),
      await one(
        `select relrowsecurity as rls,
                has_table_privilege('authenticated', oid, 'select, insert, update, delete') as client,
                has_table_privilege('anon', oid, 'select, insert, update, delete') as anyone
           from pg_class where oid = 'public.ended_shared_conversations'::regclass`,
      ),
    ],
    [CALLED, [], [], { rls: true, client: false, anyone: false }],
  );
} catch (e) {
  miss();
  console.log(
    `ERR   conversations between chapters nobody can open\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`,
  );
} finally {
  await db.exec("rollback");
}
