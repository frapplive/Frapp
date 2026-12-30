import { db, miss } from "../harness.mjs";
import { call, callable, check, one, q, rows, schoolOf, undone } from "../school-people.mjs";

// ─── Functional: a conversation between chapters with nobody left ───────────
// (delete_ended_shared_conversations.sql)
//
// `spec/behavior/chat/between-chapters.md` § When someone leaves or changes, on
// the functions the daily job calls:
//
//   - one person left keeps it; nobody left starts a year, and a look that finds
//     somebody again ends it;
//   - what goes with it, and that the two can write again afterwards;
//   - that a block never shows in which groups go;
//   - an open report keeps it, one on the request that started it too, and so do
//     files a report still holds;
//   - that it is answered until its files are gone, a few at a time;
//   - who may call what. A report landing at that moment is in
//     `scripts/db-race/shared-dm-race.mjs`.
console.log("\n=== Functional: conversations between chapters with nobody left ===");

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
  const ask = (words) =>
    call(
      "send_shared_request",
      ...[ann.user, ann.c, sue.user, sue.c, words, next()],
      ...[20, 24, 10, 30, 10],
    );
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

  const find = async (limit = 100) =>
    (await rows("find_ended_shared_conversations", limit)).map((r) => r.find_ended_shared_conversations);
  const remove = (channel) => call("delete_ended_shared_conversation", channel);
  /** One day's run, but for the files. Answers what is gone. */
  const run = async () => {
    const gone = [];
    for (const channel of await find()) if (await remove(channel)) gone.push(channel);
    return gone;
  };
  const forget = (channel) => call("forget_ended_shared_conversation", channel);
  /** As though that much time had gone by since the job first found nobody. */
  const later = (much) =>
    q(`update ended_shared_conversations set ended_at = ended_at - $1::interval`, [much]);
  const there = async (channel) =>
    (await one(`select count(*)::int as n from chat_channels where id = $1`, [channel])).n === 1;
  /** `null` while somebody is in it, else whether its year has just started. */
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
      "one person left in it keeps it, however long ago the other went",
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
      "a run that finds somebody in it again keeps it, and the year starts over after them",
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
    const some = await group(ann, bo, dee);
    const none = await group(ann, bo, eve, dee);
    for (const channel of [some, none]) await say(channel, ann);
    await leave(ann);
    for (const who of [bo, eve, dee]) await call("leave_shared_group", none, who.c, who.user);
    await run();
    await later("1 year");
    check("a group goes when everyone left it, and one person in it keeps it", [await run(), await there(some)], [
      [none],
      true,
    ]);
  });
  {
    /** Ann writes her three and leaves. What she is told a year later. */
    const told = (blocked) =>
      undone(async () => {
        const start = () =>
          call("start_shared_group", ann.user, ann.c, [bo.user, dee.user], [bo.c, dee.c], "group-dm-1", 19, 5, 24);
        if (blocked)
          for (const who of [bo, dee])
            await q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [who.user, ann.user]);
        const { channel_id: channel } = await start();
        for (const _ of [1, 2, 3]) await say(channel, ann);
        await call("leave_shared_group", channel, ann.c, ann.user);
        await run();
        await later("1 year");
        await run();
        const { n } = await one(
          `select count(opened_at)::int as n from chat_channel_seats where channel_id = $1`,
          [channel],
        );
        return { seenBy: n, answer: await start() };
      });
    check(
      "one that everybody left in it had blocked its starter from stays too, so the starter is told the same",
      [await told(false), await told(true)],
      [
        { seenBy: 2, answer: { refused: "wait" } },
        { seenBy: 0, answer: { refused: "wait" } },
      ],
    );
  }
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
    const { request_id: first } = await ask("Hello");
    const { channel_id: dm } = await call("accept_shared_request", sue.user, sue.c, first);
    await leave(ann);
    await leave(sue);
    await run();
    await later("1 year");
    const gone = await run();
    await join(ann, "Exec board", "Member");
    await join(sue, "Secretary", "Member");
    const { created, request_id: asked, channel_id: other } = await ask("Me again");
    check(
      "somebody who accepted a request is still written to straight in, in a new one",
      [gone, created, asked ?? null, other !== dm, await there(other)],
      [[dm], true, null, true, true],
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
    const [card] = (await call("frapp_reports", cam.user, false)).filter((c) => c.id === r);
    check(
      "the closed report keeps its own words, and what they were sent in",
      [card.words, card.channel_type, card.channel_id],
      ["the words", "SHARED_DM", null],
    );
  });
  for (const [how, go] of [
    ["left", leave],
    ["deleted their account", (who) => q(`select anonymize_user($1)`, [who.user])],
  ]) {
    for (const [who, other] of [
      [ann, sue],
      [sue, ann],
    ]) {
      await undone(async () => {
        const { request_id: first } = await ask("Nasty");
        await call("report_shared_request", sue.user, sue.c, first, "harassment", null);
        // Writing to somebody who asked accepts it, reported or not.
        const { channel_id: dm } = await direct(sue, ann);
        // Hers with somebody else, and one of neither.
        const more = [(await direct(ann, bo)).channel_id, (await direct(cam, dee)).channel_id];
        await go(who);
        for (const p of [other, bo, cam, dee]) await leave(p);
        await run();
        await later("1 year");
        const open = await run();
        await q(`update chat_message_reports set status = 'dismissed', resolved_at = now() where about = 'request'`);
        check(
          `an open report on the request that started it keeps that one alone, after ${who.name} ${how}`,
          [open.sort(), (await run()).filter((c) => !more.includes(c))],
          [more.sort(), [dm]],
        );
      });
    }
  }
  await undone(async () => {
    const channel = await group(ann, bo, dee);
    const message = await say(channel, ann);
    for (const who of [bo, dee]) {
      const r = await report(channel, who, ann, { status: "actioned" });
      await q(`update chat_message_reports set message_id = $2 where id = $1`, [r, message]);
    }
    const shown = async (who) => (await call("frapp_reports", who.user, false)).length;
    const before = [await shown(bo), await shown(cam)];
    for (const who of [ann, bo, dee]) await leave(who);
    await run();
    await later("1 year");
    await run();
    check(
      "a reviewer who reported the message still never sees who else did",
      [before, [await shown(bo), await shown(cam)], await there(channel)],
      [[0, 2], [0, 2], false],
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
    const first = await find(2);
    for (const channel of first) await remove(channel);
    // An earlier day's, whose files are still there.
    const again = await remove(first[1]);
    await forget(sorted[2]);
    await forget(first[0]);
    const second = await find(2);
    for (const channel of pairs) {
      await remove(channel);
      await forget(channel);
    }
    check(
      "a few go at a time, each is answered until its files are gone, and one still there can't be forgotten",
      [first, again, second, await find(), (await q(`select 1 from ended_shared_conversations`)).length],
      [sorted.slice(0, 2), true, sorted.slice(1), [], 0],
    );
  });
  await undone(async () => {
    const { channel_id: dm } = await direct(ann, bo);
    await leave(ann);
    await leave(bo);
    const early = [await run(), await remove(dm)];
    await later("1 year");
    const found = await find();
    await join(bo, "Member");
    check(
      "it can't be deleted early, nor once somebody is back since it was found",
      [early, found, await remove(dm), await there(dm)],
      [[[], false], [dm], false, true],
    );
  });

  // ── Who may ───────────────────────────────────────────────────────────────

  const CALLED = [
    "delete_ended_shared_conversation",
    "find_ended_shared_conversations",
    "forget_ended_shared_conversation",
  ];
  const ALL = [...CALLED, "shared_conversation_has_people", "shared_conversation_is_due"];
  check(
    "the API calls these three, and no client calls any or reads the table",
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
    `ERR   conversations between chapters with nobody left\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`,
  );
} finally {
  await db.exec("rollback");
}
