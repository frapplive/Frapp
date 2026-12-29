import { db, miss } from "../harness.mjs";

// ─── Functional: who gets chat's live signals (chat_signals_broadcast, #5754) ─
//
// The two triggers decide, as a row is written, whose inbox hears of it, so a
// mistake here tells somebody about a conversation they can't read. This tier
// writes one of everything and compares the exact list of inboxes signalled,
// and what each was told. `realtime.send` is a stand-in that records its
// arguments: PGlite has no `realtime` schema. That a client may listen only on
// its own inbox is `apps/web/lib/realtime/change-topics.spec.ts`'s to prove.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: who gets chat's live signals (#5754) ===");
{
  const id = (n) => `c5754000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const HOUSE = id(1);
  const OTHER_HOUSE = id(2);
  const R = { pres: id(11), bro: id(12), none: id(13), other: id(14) };
  const U = {
    pres: id(21),
    ann: id(22),
    ben: id(23),
    // In the house, without members:view, so no channel is theirs to read.
    noview: id(24),
    // A president, in another house.
    outsider: id(25),
  };
  const C = {
    general: id(31),
    exec: id(32),
    annOnly: id(33),
    dm: id(34),
    pair: id(36),
    tier: id(37),
    other: id(35),
    shared: id(38),
  };
  const TIER = id(41);
  const nameOf = Object.fromEntries(
    Object.entries(U).map(([name, user]) => [`inbox:${user}`, name]),
  );

  const results = [];
  const check = (name, got, want) => {
    const [a, b] = [JSON.stringify(got), JSON.stringify(want)];
    results.push({ name, ok: a === b, detail: `got ${a}, want ${b}` });
  };
  /** Runs `sql` and returns what was sent, by who heard it. */
  const sent = async (sql, params = []) => {
    await db.exec("delete from realtime.sent");
    await db.query(sql, params);
    const { rows } = await db.query(
      "select topic, event, payload, private from realtime.sent order by topic, payload->>'channel_id'",
    );
    return rows.map((r) => ({ ...r, who: nameOf[r.topic] ?? r.topic }));
  };
  const who = (signals) => signals.map((s) => s.who).sort();
  const message = (n, channel, sender, extra = "") =>
    `insert into chat_messages (id, channel_id, sender_id, content, kind ${extra && ", author_name"})
     values ('${id(n)}', '${channel}', '${sender}', 'the secret', '${extra || "text"}' ${extra && ", 'Old import'"})`;

  try {
    await db.exec(`
      begin;
      create schema if not exists realtime;
      create table realtime.sent (payload jsonb, event text, topic text, private boolean);
      create or replace function realtime.send(
        payload jsonb, event text, topic text, private boolean default true
      ) returns void language sql
        as $$ insert into realtime.sent values (payload, event, topic, private) $$;

      insert into chapters (id, name, university) values
        ('${HOUSE}', 'House', 'U'), ('${OTHER_HOUSE}', 'Other', 'U');
      insert into roles (id, chapter_id, name, permissions) values
        ('${R.pres}', '${HOUSE}', 'Head', '{*}'),
        ('${R.bro}', '${HOUSE}', 'Brother', '{members:view}'),
        ('${R.none}', '${HOUSE}', 'Nothing', '{}'),
        ('${R.other}', '${OTHER_HOUSE}', 'Head', '{*}');
      insert into role_tiers (id, chapter_id, position, name)
      values ('${TIER}', '${HOUSE}', 900, 'Tier under test');
      update roles set tier_id = '${TIER}' where id = '${R.bro}';
      insert into users (id, supabase_auth_id, email) values
        ${Object.entries(U)
          .map(
            ([name, user]) =>
              `('${user}', gen_random_uuid(), '${name}@test.local')`,
          )
          .join(",\n        ")};
      insert into members (user_id, chapter_id, role_ids) values
        ('${U.pres}', '${HOUSE}', '{${R.pres}}'),
        ('${U.ann}', '${HOUSE}', '{${R.bro}}'),
        ('${U.ben}', '${HOUSE}', '{${R.bro}}'),
        ('${U.noview}', '${HOUSE}', '{${R.none}}'),
        ('${U.outsider}', '${OTHER_HOUSE}', '{${R.other}}');
      -- A trigger may add the Everyone role, which carries members:view.
      update members set role_ids = '{${R.none}}' where user_id = '${U.noview}';
      insert into chat_channels (id, chapter_id, name, type, who_can_see) values
        ('${C.general}', '${HOUSE}', 'general-t', 'PUBLIC', null),
        ('${C.exec}', '${HOUSE}', 'exec-t', 'ROLE_GATED', '{role:${R.pres}}'),
        ('${C.tier}', '${HOUSE}', 'tier-t', 'ROLE_GATED', '{tier:${TIER}}'),
        ('${C.other}', '${OTHER_HOUSE}', 'general-t', 'PUBLIC', null);
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${C.annOnly}', '${HOUSE}', 'private-t', 'PRIVATE', '{${U.ann}}'),
        ('${C.pair}', '${HOUSE}', 'pair-t', 'PRIVATE', '{${U.ann},${U.ben}}'),
        ('${C.dm}', '${HOUSE}', 'dm-t', 'DM', '{${U.ann},${U.ben}}');
      -- Both have written, so the limits on a first message are past.
      insert into chat_channels (id, name, type, seat_pair) values
        ('${C.shared}', 'shared-t', 'SHARED_DM', 'ann|outsider');
      insert into chat_channel_seats (channel_id, user_id, chapter_id, wrote_at) values
        ('${C.shared}', '${U.ann}', '${HOUSE}', now()),
        ('${C.shared}', '${U.outsider}', '${OTHER_HOUSE}', now());
    `);

    // ── Messages ──────────────────────────────────────────────────────────
    const general = await sent(message(101, C.general, U.ann));
    check(
      "a public channel reaches each reader once, not a member without members:view or another house",
      who(general),
      ["ann", "ben", "pres"],
    );
    check(
      "every signal is private, on the message event",
      [...new Set(general.map((s) => `${s.private} ${s.event}`))],
      ["true message"],
    );
    check(
      "a signal carries ids and times, never the message",
      [
        general[0].payload.op,
        general[0].payload.channel_id,
        Object.keys(general[0].payload.rows[0]).sort(),
        JSON.stringify(general).includes("secret"),
      ],
      [
        "INSERT",
        C.general,
        [
          "client_message_id",
          "deleted_at",
          "edited_at",
          "id",
          "is_deleted",
          "sender_id",
          "thread_root_id",
        ],
        false,
      ],
    );
    check(
      "a role's channel reaches that role",
      who(await sent(message(102, C.exec, U.pres))),
      ["pres"],
    );
    check(
      "a channel open to a tier reaches the roles in it, and the president",
      who(await sent(message(110, C.tier, U.ann))),
      ["ann", "ben", "pres"],
    );
    check(
      "a private channel reaches its people, not the president",
      who(await sent(message(103, C.annOnly, U.ann))),
      ["ann"],
    );
    check(
      "a direct message reaches its two people",
      who(await sent(message(104, C.dm, U.ann))),
      ["ann", "ben"],
    );
    check(
      "another house's message stays there",
      who(await sent(message(105, C.other, U.outsider))),
      ["outsider"],
    );
    check(
      "a direct message between two chapters reaches its two people, and neither chapter's president",
      who(
        await sent(
          `insert into chat_messages (id, channel_id, sender_id, content, from_chapter_id)
           values ('${id(130)}', '${C.shared}', '${U.ann}', 'the secret', '${HOUSE}')`,
        ),
      ),
      ["ann", "outsider"],
    );
    check(
      "imported history tells nobody",
      who(await sent(message(106, C.general, U.ann, "imported"))),
      [],
    );

    const edit = await sent(
      `update chat_messages set content = 'new', edited_at = now() where id = '${id(104)}'`,
    );
    check(
      "an edit reaches the same people and says so",
      [
        who(edit),
        edit[0].payload.op,
        edit[0].payload.rows[0].edited_at !== null,
      ],
      [["ann", "ben"], "UPDATE", true],
    );
    const del = await sent(
      `update chat_messages set is_deleted = true, deleted_at = now() where id = '${id(103)}'`,
    );
    check(
      "a delete reaches the same people and says so",
      [who(del), del[0].payload.rows[0].is_deleted],
      [["ann"], true],
    );

    const two = await sent(
      `insert into chat_messages (channel_id, sender_id, content)
       select c, '${U.ann}', 'x' from unnest(array['${C.annOnly}', '${C.dm}']::uuid[]) c`,
    );
    check(
      "one statement over two channels tells each reader about their own",
      two.map((s) => [s.who, s.payload.channel_id, s.payload.rows.length]),
      [
        ["ann", C.annOnly, 1],
        ["ann", C.dm, 1],
        ["ben", C.dm, 1],
      ],
    );

    const bulk = await sent(
      `insert into chat_messages (channel_id, sender_id, content)
       select '${C.dm}', '${U.ann}', 'x' from generate_series(1, 51)`,
    );
    check(
      "a bulk write says only that the channel changed",
      bulk.map((s) => [s.who, s.payload.rows]),
      [
        ["ann", null],
        ["ben", null],
      ],
    );

    // ── Reactions and votes ───────────────────────────────────────────────
    const act = (n, on, by, type) =>
      `insert into chat_message_actions (id, message_id, user_id, action_type, payload)
       values ('${id(n)}', '${id(on)}', '${by}', '${type}', '{"option_id":"a"}')`;
    const reacted = await sent(act(201, 104, U.ben, "reaction:👍"));
    check(
      "a reaction reaches the readers of its channel, as its row",
      [
        who(reacted),
        reacted[0].event,
        Object.keys(reacted[0].payload.rows[0]).sort(),
      ],
      [
        ["ann", "ben"],
        "action",
        ["action_type", "created_at", "id", "message_id", "payload", "user_id"],
      ],
    );

    await db.exec(
      `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id) values ('${HOUSE}', '${U.ben}', '${U.ann}')`,
    );
    check(
      "a blocked member's reaction never reaches the one who blocked them",
      who(await sent(act(202, 101, U.ann, "reaction:🔥"))),
      ["ann", "pres"],
    );
    check(
      "the block is one way",
      who(await sent(act(203, 101, U.ben, "reaction:🔥"))),
      ["ann", "ben", "pres"],
    );
    check(
      "a blocked member's vote still counts for everyone",
      who(await sent(act(204, 101, U.ann, "vote"))),
      ["ann", "ben", "pres"],
    );
    check(
      "a changed vote reaches everyone",
      (
        await sent(
          `update chat_message_actions set payload = '{"option_id":"b"}' where id = '${id(204)}'`,
        )
      )
        .map((s) => [s.who, s.payload.op, s.payload.rows[0].payload.option_id])
        .sort(),
      [
        ["ann", "UPDATE", "b"],
        ["ben", "UPDATE", "b"],
        ["pres", "UPDATE", "b"],
      ],
    );
    const undone = await sent(
      `delete from chat_message_actions where id = '${id(202)}'`,
    );
    check(
      "a reaction taken back reaches everyone, as a bare id",
      [who(undone), undone[0].payload.rows],
      [["ann", "ben", "pres"], [{ id: id(202) }]],
    );
    check(
      "a message purged with its reactions tells nobody",
      who(await sent(`delete from chat_messages where id = '${id(101)}'`)),
      [],
    );

    await db.query(message(111, C.general, U.ann));
    check(
      "every reaction signal is private too, as each kind of write",
      [
        ...(await sent(act(206, 111, U.ann, "reaction:👏"))),
        ...(await sent(
          `update chat_message_actions set payload = '{}' where id = '${id(206)}'`,
        )),
        ...(await sent(
          `delete from chat_message_actions where id = '${id(206)}'`,
        )),
      ]
        .map((s) => `${s.payload.op} ${s.event} ${s.private}`)
        .filter((each, i, all) => all.indexOf(each) === i),
      ["INSERT action true", "UPDATE action true", "DELETE action true"],
    );
    // Both people are in both houses for this one; the block is in one.
    await db.exec(`
      insert into members (user_id, chapter_id, role_ids)
      select u, '${OTHER_HOUSE}', '{${R.other}}' from unnest(array['${U.ann}', '${U.ben}']::uuid[]) u`);
    check(
      "a block in one house hides nothing in another",
      who(await sent(act(207, 105, U.ann, "reaction:👏"))),
      ["ann", "ben", "outsider"],
    );
    await db.exec(
      `delete from members where chapter_id = '${OTHER_HOUSE}' and user_id in ('${U.ann}', '${U.ben}')`,
    );
    const many = (n) =>
      `insert into chat_message_actions (message_id, user_id, action_type, payload)
       select '${id(104)}', '${U.ann}', 'reaction:' || g, '{}' from generate_series(1, ${n}) g`;
    const fifty = await sent(many(50));
    await db.exec(
      `delete from chat_message_actions where action_type ~ 'reaction:[0-9]'`,
    );
    const more = await sent(many(51));
    check(
      "fifty reactions in one write are sent, more are not named",
      [fifty[0].payload.rows.length, more[0].payload.rows],
      [50, null],
    );

    // ── Access that ends ──────────────────────────────────────────────────
    await db.exec(
      `update chat_channels set member_ids = '{${U.ann}}' where id = '${C.pair}'`,
    );
    check(
      "someone taken out of a channel hears nothing more from it",
      who(await sent(message(107, C.pair, U.ann))),
      ["ann"],
    );
    await db.exec(`delete from members where user_id = '${U.ben}'`);
    check(
      "someone who left the house hears nothing more from it",
      who(await sent(message(108, C.general, U.ann))),
      ["ann", "pres"],
    );

    // ── Safety ────────────────────────────────────────────────────────────
    const { rows: grants } = await db.query(
      `select has_function_privilege('authenticated', 'public.chat_channel_readable_by(uuid, uuid)', 'execute') as readable_by,
              has_function_privilege('authenticated', 'public.can_read_chat_channel(uuid)', 'execute') as can_read`,
    );
    check(
      "a client may ask what it can read, not what somebody else can",
      grants[0],
      { readable_by: false, can_read: true },
    );

    await db.exec(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language plpgsql as $$ begin raise exception 'realtime is down'; end $$;`);
    await db.query(message(109, C.general, U.ann));
    await db.query(act(205, 109, U.ann, "reaction:👍"));
    const { rows: kept } = await db.query(
      `select (select count(*)::int from chat_messages where id = '${id(109)}') as messages,
              (select count(*)::int from chat_message_actions where id = '${id(205)}') as actions`,
    );
    check(
      "a signal that can't be sent never fails the message or the reaction",
      kept[0],
      { messages: 1, actions: 1 },
    );
  } catch (error) {
    results.push({ name: "the tier ran", ok: false, detail: String(error) });
  } finally {
    await db.exec("rollback");
  }

  for (const { name, ok, detail } of results) {
    if (!ok) miss();
    console.log(ok ? `OK    ${name}` : `MISS  ${name}\n        ↳ ${detail}`);
  }
}
