import { readFileSync } from "node:fs";

import { db, miss } from "../harness.mjs";

// ─── Functional: someone out of reach is sent a request ─────────────────────
// (message_requests.sql)
//
// `spec/behavior/chat/between-chapters.md` § Requests, on the functions the API
// calls:
//
//   - who is `open`, `request` or `sent` to whom once one of them has asked;
//   - that the person who asked gets the same bytes whatever became of it;
//   - every refusal, and that it says only what the sender did;
//   - when a request is shown to the person it was sent to, and that every act
//     on one that isn't is the same nothing;
//   - the conversation an accepted one makes, however it was accepted;
//   - reports, someone whose requests keep being declined, and deletions;
//   - who may call what.
console.log("\n=== Functional: requests between chapters ===");

const id = (end) => `c9342000-0000-4000-8000-${String(end).padStart(12, "0")}`;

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
/** What one call of a function answers. */
const call = async (fn, ...args) =>
  (
    await one(
      `select ${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as r`,
      args,
    )
  ).r;
/**
 * Runs `fn` and takes back everything it wrote. Released too, or the one around
 * it would only go back as far as this.
 */
const undone = async (fn) => {
  await db.exec("savepoint undone");
  try {
    return await fn();
  } finally {
    await db.exec("rollback to savepoint undone; release savepoint undone");
  }
};
/** Runs a write: "ok", or the code it was refused with. */
const attempt = async (sql, params) => {
  await db.exec("savepoint attempt");
  try {
    await q(sql, params);
    return "ok";
  } catch (e) {
    await db.exec("rollback to savepoint attempt");
    return e.code;
  }
};
const constant = (name) =>
  Number(
    new RegExp(`${name} = (\\d+)`).exec(
      readFileSync(
        new URL(
          "../../../packages/validation/src/between-chapters.ts",
          import.meta.url,
        ),
        "utf8",
      ),
    )?.[1],
  );
const PER_DAY = constant("SHARED_REQUESTS_PER_DAY");
const PER_WEEK = constant("SHARED_REQUESTS_PER_WEEK");
const PER_CHAPTER = constant("SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK");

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
  `);

  // ── The school ────────────────────────────────────────────────────────────

  const SCHOOL = id(1);
  await q(
    `insert into schools (id, name, short_name, status) values ($1, 'Test Tech', 'TT', 'verified')`,
    [SCHOOL],
  );
  let made = 100;
  const next = () => id((made += 1));
  const chapter = async (name) => {
    const c = next();
    await q(
      `insert into chapters (id, name, university) values ($1, $2, 'TT')`,
      [c, name],
    );
    await q(
      `insert into school_chapters (school_id, chapter_id, status) values ($1, $2, 'active')`,
      [SCHOOL, c],
    );
    await q(`select * from check_school_chapter($1, $2, $3, null, null)`, [
      SCHOOL,
      c,
      name,
    ]);
    return c;
  };
  const SYSTEM = { President: "PRESIDENT", Grad: "ALUMNI" };
  /** Puts someone in a chapter with one role, instead of any they had there. */
  const join = async (user, c, role, at = "2026-01-01") => {
    await q(
      `insert into roles (chapter_id, name, system_key, permissions) values ($1, $2, $3, $4)
       on conflict (chapter_id, name) do nothing`,
      [
        c,
        role,
        SYSTEM[role] ?? null,
        role === "President"
          ? ["*"]
          : role === "Nothing"
            ? []
            : ["members:view"],
      ],
    );
    const { id: roleId } = await one(
      `select id from roles where chapter_id = $1 and name = $2`,
      [c, role],
    );
    await q(`delete from members where user_id = $1 and chapter_id = $2`, [
      user,
      c,
    ]);
    await q(
      `insert into members (user_id, chapter_id, role_ids, created_at) values ($1, $2, $3, $4)`,
      [user, c, [roleId], at],
    );
    // Joining may add a chapter's Everyone role, so the role is set again.
    await q(
      `update members set role_ids = $3 where user_id = $1 and chapter_id = $2`,
      [user, c, [roleId]],
    );
  };
  const person = async (name, c, role, at) => {
    const user = next();
    await q(
      `insert into users (id, supabase_auth_id, email, display_name) values ($1, $1, $2, $3)`,
      [user, `${user}@requests.test`, name],
    );
    await ring(user, "beta");
    await join(user, c, role, at);
    return { user, c, name };
  };
  const ring = (user, name) =>
    q(
      `insert into user_release_rings (user_id, ring) values ($1, $2)
       on conflict (user_id) do update set ring = excluded.ring`,
      [user, name],
    );
  const at = (who, c) => ({ ...who, c });

  const [A, B, D] = [
    await chapter("Alpha"),
    await chapter("Beta"),
    await chapter("Delta"),
  ];
  const ann = await person("Ann", A, "Social chair");
  const bo = await person("Bo", B, "Secretary");
  const dee = await person("Dee", D, "Treasurer");
  const eve = await person("Eve", B, "Treasurer");
  const newcomer = await person(
    "Newcomer",
    A,
    "Secretary",
    new Date(Date.now() - 23 * 3_600_000),
  );
  const plain = await person("Plain", A, "Plain");
  const nobody = { user: id(99), c: B };

  // ── What each person can do ───────────────────────────────────────────────

  const LIMITS = [PER_DAY, PER_WEEK, PER_CHAPTER];
  const ask = (from, to, words = "Hello", client = next(), limits = LIMITS) =>
    call(
      "send_shared_request",
      from.user,
      from.c,
      to.user,
      to.c,
      words,
      client,
      20,
      24,
      ...limits,
    );
  const start = (from, to, perDay = 20) =>
    call("start_shared_dm", from.user, from.c, to.user, to.c, perDay, 24);
  const open = (who, r) => call("open_shared_request", who.user, who.c, r);
  const accept = (who, r) => call("accept_shared_request", who.user, who.c, r);
  const decline = (who, r, block = false) =>
    call("decline_shared_request", who.user, who.c, r, block);
  const report = (who, r) =>
    call("report_shared_request", who.user, who.c, r, "spam", "a note");
  const wrote = (who, channel) =>
    call("accept_request_by_writing", who.user, channel);
  const sent = (who, r = null) =>
    q(`select * from shared_requests_sent($1, $2, $3)`, [who.c, who.user, r]);
  const received = (who, r = null) =>
    q(`select * from shared_requests_received($1, $2, $3)`, [
      who.c,
      who.user,
      r,
    ]);
  const dms = (who) =>
    q(`select * from shared_dms($1, $2)`, [who.c, who.user]);
  const reach = (from, to) =>
    call("chat_reach", from.user, from.c, to.user, to.c);
  const card = (viewer, who) =>
    q(`select * from person_between_chapters($1, $2, $3, $4)`, [
      viewer.user,
      viewer.c,
      who.user,
      who.c,
    ]);
  const page = (viewer, c) =>
    q(`select * from find_people_between_chapters($1, $2, null, $3, 100)`, [
      viewer.user,
      viewer.c,
      c,
    ]);
  const say = (channel, who, over = {}) =>
    attempt(
      `insert into chat_messages (channel_id, sender_id, from_chapter_id, content, kind, metadata, client_message_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())`,
      [
        channel,
        who.user,
        who.c,
        over.words ?? "later",
        over.kind ?? "text",
        over.metadata ?? {},
        over.client ?? null,
      ],
    );
  const block = (by, about) =>
    q(
      `insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`,
      [by.user, about.user],
    );
  const leave = (who) =>
    q(`delete from members where user_id = $1 and chapter_id = $2`, [
      who.user,
      who.c,
    ]);
  const stop = (who) =>
    q(`insert into chat_shared_stops (user_id) values ($1)`, [who.user]);
  const stored = (r) =>
    one(`select * from chat_message_requests where id = $1`, [r]);
  const count = async (sql, params) => (await q(sql, params)).length;
  const signalled = async (fn) => {
    await db.exec("delete from realtime.sent");
    const answer = await fn();
    const rows = await q(
      `select payload, topic, private from realtime.sent where event = 'requests' order by topic`,
    );
    return [
      answer,
      rows.map((r) => [
        [ann, bo].find((p) => r.topic === `inbox:${p.user}`)?.name ?? r.topic,
        r.payload,
        r.private,
      ]),
    ];
  };

  // ── Asking ────────────────────────────────────────────────────────────────

  check(
    "someone with another job is there to ask, and can't be written to straight in",
    [await reach(ann, bo), await start(ann, bo), await start(ann, nobody)],
    [
      "request",
      { refused: "not_found", ask_first: true },
      { refused: "not_found", ask_first: false },
    ],
  );
  check(
    "their chapter's page, the chapters and their card say so",
    [
      (await page(ann, B)).map((r) => [r.name, r.reach]),
      (
        await q(`select name from find_chapters_between($1, $2)`, [ann.user, A])
      ).map((r) => r.name),
      (await card(ann, bo)).map((r) => [r.name, r.reach]),
    ],
    [
      [
        ["Bo", "request"],
        ["Eve", "request"],
      ],
      ["Beta", "Delta"],
      [["Bo", "request"]],
    ],
  );
  const CLIENT = next();
  const [asked, heard] = await signalled(() => ask(ann, bo, "hi Bo", CLIENT));
  const R = asked.request_id;
  check(
    "asking stores it and tells both people's apps to read again, with nothing in the signal",
    [asked.created, heard],
    [
      true,
      [
        ["Ann", {}, true],
        ["Bo", {}, true],
      ],
    ],
  );
  check(
    "the same send again is the same request, and another one is refused",
    [await ask(ann, bo, "hi Bo", CLIENT), await ask(ann, bo, "more")],
    [
      { created: false, request_id: R },
      { refused: "already_asked" },
    ],
  );
  check(
    "only what the sender is or did is said, first of all",
    [
      await ask(newcomer, dee),
      await ask(newcomer, nobody),
      await ask(plain, dee),
      await ask(ann, nobody),
      await ask(ann, ann),
      await ask(ann, at(ann, B)),
      await ask(at(ann, B), dee),
      await ask(ann, { user: null, c: B }),
      await ask(ann, { user: dee.user, c: B }),
      await undone(async () => {
        await stop(ann);
        return [await ask(ann, dee), await ask(ann, nobody)];
      }),
      await undone(async () => {
        await q(`update chapters set name = 'Alpha Two' where id = $1`, [A]);
        return [await ask(ann, dee), await ask(ann, nobody)];
      }),
    ],
    [
      { refused: "too_new" },
      { refused: "too_new" },
      { refused: "not_found" },
      { refused: "not_found" },
      { refused: "not_found" },
      { refused: "not_found" },
      { refused: "not_found" },
      { refused: "not_found" },
      { refused: "not_found" },
      [{ refused: "stopped" }, { refused: "stopped" }],
      [{ refused: "unchecked" }, { refused: "unchecked" }],
    ],
  );
  const MAX = constant("SHARED_REQUEST_MAX_CHARS");
  check(
    "the words are SHARED_REQUEST_MAX_CHARS at most, and some",
    [
      await attempt(`select send_shared_request($1, $2, $3, $4, repeat('é', $5), 'c', 20, 24, 9, 9, 9)`, [ann.user, A, dee.user, D, MAX]),
      await attempt(`update chat_message_requests set words = repeat('é', $2) where id = $1`, [R, MAX + 1]),
      await attempt(`update chat_message_requests set words = '' where id = $1`, [R]),
    ],
    ["ok", "23514", "23514"],
  );
  await q(`delete from chat_message_requests where id <> $1`, [R]);
  await undone(async () => {
    const second = at(ann, await chapter("Epsilon"));
    await join(second.user, second.c, "Social chair");
    const there = [];
    for (let n = 0; n < 4; n += 1) {
      there.push(await person(`There ${n}`, D, "Risk manager"));
    }
    const answers = [];
    for (const [n, who] of there.entries()) {
      const r = await ask(n % 2 ? second : ann, who);
      answers.push(r.refused ?? r.created);
    }
    check(
      "so many a week to one chapter, whichever of their own they ask from",
      answers,
      Array.from({ length: 4 }, (_, n) =>
        n < PER_CHAPTER ? true : "request_chapter_limit",
      ),
    );
    // Four are sent by now, the one to Bo among them and one from the second.
    const last = there[3];
    const limited = async (limits) => {
      const r = await ask(ann, last, "x", next(), limits);
      return r.refused ?? r.created;
    };
    check(
      "and so many a day and a week, wherever they come from or go, whoever is asked",
      [
        await limited([4, 30, 9]),
        await limited([9, 4, 9]),
        await ask(ann, nobody, "x", next(), [4, 30, 9]),
      ],
      [
        "request_daily_limit",
        "request_weekly_limit",
        { refused: "request_daily_limit" },
      ],
    );
    const age = (interval) =>
      q(`update chat_message_requests set sent_at = now() - $1::interval`, [
        interval,
      ]);
    await age("25 hours");
    const day = await undone(() => limited([4, 30, 9]));
    const week = await limited([9, 4, 9]);
    await age("8 days");
    check(
      "older ones don't count",
      [day, week, await undone(() => limited([4, 4, 3]))],
      [true, "request_weekly_limit", true],
    );
  });

  // ── Reach, once someone has asked ─────────────────────────────────────────

  check(
    "it is sent for who asked and open for who was asked",
    [await reach(ann, bo), await reach(bo, ann), await reach(bo, eve)],
    ["sent", "open", "none"],
  );
  await undone(async () => {
    await join(ann.user, D, "Social chair");
    check(
      "whichever chapter either of them uses",
      [
        await reach(at(ann, D), bo),
        await ask(at(ann, D), bo),
        await reach(bo, at(ann, D)),
        // It sits in the chapter it was sent from.
        (await sent(at(ann, D))).length,
        (await card(at(ann, D), bo)).map((r) => r.reach),
      ],
      ["sent", { refused: "already_asked" }, "open", 0, ["sent"]],
    );
  });
  await undone(async () => {
    await join(ann.user, A, "Secretary");
    check("and still once they have the same job", await reach(ann, bo), "sent");
  });
  await undone(async () => {
    const seen = [];
    const phones = async (sql) => {
      await q(sql, [dee.user]);
      seen.push([await reach(ann, dee), await reach(eve, dee)]);
    };
    await phones(
      `insert into push_tokens (user_id, token, opens_shared_direct) values ($1, 'rq-old', true)`,
    );
    await phones(
      `insert into push_tokens (user_id, token, opens_shared_direct, opens) values ($1, 'rq-other', true, '{groups}')`,
    );
    await phones(
      `insert into push_tokens (user_id, token, opens_shared_direct, opens) values ($1, 'rq-new', true, '{groups,requests}')`,
    );
    check(
      "someone whose phones all lack the requests screen can't be asked, and can be written to",
      seen,
      [
        ["none", "open"],
        ["none", "open"],
        ["request", "open"],
      ],
    );
    await q(
      `insert into push_tokens (user_id, token) values ($1, 'rq-bo')`,
      [bo.user],
    );
    check(
      "someone already asked is still there, whatever phone they get",
      await reach(ann, bo),
      "sent",
    );
    const [, words] = /PHONE_OPENS = \[(.*)\]/.exec(
      readFileSync(
        new URL(
          "../../../packages/validation/src/between-chapters.ts",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    check(
      "and the phone app names that screen with the word the rule reads",
      JSON.parse(`[${words}]`).includes("requests"),
      true,
    );
  });

  // ── What the sender can tell ──────────────────────────────────────────────

  /** Everything someone who asked can be answered about the person they asked. */
  const senderSees = async (from = ann, to = bo, r = R, client = CLIENT) =>
    JSON.stringify([
      await sent(from),
      await sent(from, r),
      await reach(from, to),
      await ask(from, to, "again"),
      await ask(from, to, "hi Bo", client),
      await start(from, to),
      await page(from, to.c),
      await q(`select * from find_people_between_chapters($1, $2, $3)`, [
        from.user,
        from.c,
        to.name,
      ]),
      await q(`select * from find_chapters_between($1, $2)`, [
        from.user,
        from.c,
      ]),
      await card(from, to),
      await dms(from),
      await received(from),
      await q(`select * from chat_shared_seats($1, $2)`, [from.user, from.c]),
      await call("shared_finder_state", from.c, from.user),
      // What only the other person may do.
      await open(from, r),
      await accept(from, r),
      await decline(from, r, true),
      await report(from, r),
    ]);
  const waiting = await senderSees();
  const became = {
    opened: () => open(bo, R),
    declined: () => decline(bo, R),
    "declined and blocked": () => decline(bo, R, true),
    blocked: () => block(bo, ann),
    "blocked in a chapter": () =>
      q(
        `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id) values ($1, $2, $3)`,
        [B, bo.user, ann.user],
      ),
    "blocked and unblocked": async () => {
      await decline(bo, R, true);
      await q(`delete from user_blocks`);
    },
    reported: () => report(bo, R),
  };
  for (const [what, act] of Object.entries(became)) {
    await undone(async () => {
      await act();
      check(
        `someone whose request was ${what} is told what someone waiting is`,
        (await senderSees()) === waiting,
        true,
      );
    });
  }
  for (const [what, act, back] of [
    [
      "whose chapter took another name",
      () => q(`update chapters set name = 'Frapp Support' where id = $1`, [A]),
      () => q(`update chapters set name = 'Alpha' where id = $1`, [A]),
    ],
    [
      "who went back to the stable ring",
      () => ring(ann.user, "stable"),
      () => ring(ann.user, "beta"),
    ],
    [
      "Frapp stopped",
      () => stop(ann),
      () => q(`delete from chat_shared_stops`),
    ],
  ]) {
    await undone(async () => {
      await act();
      const waits = await senderSees();
      const declined = await undone(async () => {
        await q(
          `update chat_message_requests set state = 'declined', decided_at = now() where id = $1`,
          [R],
        );
        return senderSees();
      });
      check(
        `a sender ${what} still sees it sent, and the person asked has nothing to answer until that ends`,
        [
          (await sent(ann)).map((r) => [r.name, r.words]),
          declined === waits,
          (await received(bo)).length,
          await open(bo, R),
          await accept(bo, R),
          await decline(bo, R, true),
          await report(bo, R),
          (await card(bo, ann)).length,
          await back().then(async () => (await received(bo)).length),
        ],
        [[["Bo", "hi Bo"]], true, 0, false, null, false, null, 0, 1],
      );
    });
  }
  await undone(async () => {
    await block(bo, dee);
    const [answer, told] = await signalled(() => ask(dee, bo));
    check(
      "asking someone who blocked you looks like asking anyone, and they never see it",
      [
        answer.created,
        told.length,
        (await sent(dee)).map((r) => r.name),
        await reach(dee, bo),
        (await received(bo)).map((r) => r.name),
        await decline(bo, answer.request_id),
      ],
      [true, 2, ["Bo"], "sent", ["Ann"], false],
    );
  });
  check(
    "their own row has no column for what became of it",
    Object.keys((await sent(ann))[0]),
    [
      "id",
      "user_id",
      "name",
      "avatar_url",
      "title",
      "chapter_id",
      "chapter_name",
      "chapter_kind",
      "branding",
      "words",
      "sent_at",
    ],
  );

  // ── What the person asked sees ────────────────────────────────────────────

  check(
    "who it is from, for which chapter, and what they wrote, only in the chapter it was sent to",
    [
      (await received(bo)).map((r) => [
        r.id === R,
        r.user_id === ann.user,
        r.name,
        r.title,
        r.chapter_name,
        r.words,
        r.opened,
      ]),
      (await received(eve)).length,
      (await received(at(bo, A))).length,
      (await received(bo, id(98))).length,
      await undone(async () => {
        await join(bo.user, D, "Secretary");
        return [(await received(at(bo, D))).length, await open(at(bo, D), R)];
      }),
    ],
    [
      [[true, true, "Ann", "Social chair", "Alpha", "hi Bo", false]],
      0,
      0,
      0,
      [0, false],
    ],
  );
  await undone(async () => {
    const [first, told] = await signalled(() => open(bo, R));
    const { opened_at: when } = await stored(R);
    const [again, silent] = await signalled(() => open(bo, R));
    check(
      "opening it is kept once, and only their own devices hear",
      [
        first,
        told.map(([name]) => name),
        (await received(bo))[0].opened,
        again,
        silent,
        String((await stored(R)).opened_at) === String(when),
        await open(eve, R),
        await open(bo, id(98)),
        await open(bo, null),
      ],
      [true, ["Bo"], true, true, [], true, false, false, false],
    );
  });
  for (const [what, act] of [
    ["the sender left the chapter they wrote from", () => leave(ann)],
    ["the person asked left the chapter it was sent to", () => leave(bo)],
    [
      "the person asked can't see members there now",
      () => join(bo.user, B, "Nothing"),
    ],
    ["the person asked blocked the sender", () => block(bo, ann)],
  ]) {
    await undone(async () => {
      await act();
      check(
        `once ${what} it isn't there, and nothing can be done to it`,
        [
          (await received(bo)).length,
          await open(bo, R),
          await accept(bo, R),
          await decline(bo, R),
          await report(bo, R),
          (await stored(R)).state,
        ],
        [0, false, null, false, null, "waiting"],
      );
    });
  }
  await undone(async () => {
    await block(bo, ann);
    await q(`delete from user_blocks`);
    check(
      "a block is never kept as an answer: unblocking brings it back",
      (await received(bo)).map((r) => r.name),
      ["Ann"],
    );
  });
  for (const [what, role] of [
    ["lost their job", "Plain"],
    ["became an alum", "Grad"],
  ]) {
    await undone(async () => {
      await join(ann.user, A, role);
      const theirs = await card(bo, ann);
      const ok = await accept(bo, R);
      check(
        `the sender ${what} since: it stays, has a card, and can be accepted`,
        [
          theirs.map((r) => [r.name, r.reach]),
          ok.accepted,
          await say(ok.channel_id, ann),
        ],
        [[["Ann", "none"]], true, "ok"],
      );
    });
    await undone(async () => {
      await join(bo.user, B, role);
      check(
        `the person asked ${what} since: the same`,
        [(await received(bo)).length, (await accept(bo, R)).accepted],
        [1, true],
      );
    });
  }
  check(
    "their card is for the chapter they asked from, and for nobody else",
    [
      (await card(bo, ann)).length,
      (await card(bo, at(ann, D))).length,
      (await card(bo, at(ann, B))).length,
      await undone(async () => {
        await join(ann.user, A, "Plain");
        return [(await card(bo, ann)).length, (await card(eve, ann)).length];
      }),
      // In a third chapter too, which the request doesn't say.
      await undone(async () => {
        await join(ann.user, D, "Plain");
        return (await card(bo, at(ann, D))).length;
      }),
      await undone(async () => {
        await join(bo.user, D, "Plain");
        return (await card(ann, at(bo, D))).length;
      }),
    ],
    [1, 0, 0, [1, 0], 0, 0],
  );

  // ── Declining ─────────────────────────────────────────────────────────────

  await undone(async () => {
    const [first, told] = await signalled(() => decline(bo, R));
    check(
      "a decline tells nobody but the one who declined, and is final for the request",
      [
        first,
        told.map(([name]) => name),
        (await received(bo)).length,
        await decline(bo, R),
        await accept(bo, R),
        await open(bo, R),
        await decline(eve, R),
        await decline(ann, R),
        (await stored(R)).state,
      ],
      [true, ["Bo"], 0, true, null, false, false, false, "declined"],
    );
  });
  await undone(async () => {
    await decline(bo, R, true);
    check(
      "blocking from it is on the person, with the chapter they wrote from",
      [
        await q(`select blocker_user_id = $1 as by, blocked_user_id = $2 as about, chapter_id = $3 as c from user_blocks`, [bo.user, ann.user, A]),
        await count(`select 1 from chat_member_blocks`),
        await reach(bo, ann),
        await decline(bo, R, true),
      ],
      [[{ by: true, about: true, c: true }], 0, "none", true],
    );
  });
  await undone(async () => {
    await join(ann.user, B, "Plain");
    await decline(bo, R, true);
    check(
      "blocking someone who is also in your chapter is that chapter's block",
      [
        await q(`select chapter_id = $1 as c, blocker_user_id = $2 as by, blocked_user_id = $3 as about from chat_member_blocks`, [B, bo.user, ann.user]),
        await count(`select 1 from user_blocks`),
        await decline(bo, R, true),
      ],
      [[{ c: true, by: true, about: true }], 0, true],
    );
  });

  // ── Accepting ─────────────────────────────────────────────────────────────

  await undone(async () => {
    const before = await stored(R);
    await q(
      `update chat_message_requests set sent_at = now() - interval '5 days' where id = $1`,
      [R],
    );
    const [ok, told] = await signalled(() => accept(bo, R));
    const DM = ok.channel_id;
    check(
      "accepting makes the conversation, once, and tells both",
      [
        ok.accepted,
        ok.from_user_id === ann.user,
        ok.from_chapter_id === A,
        told.map(([name]) => name),
        await accept(bo, R),
        await accept(eve, R),
        await decline(bo, R),
        await open(bo, R),
        await report(bo, R),
      ],
      [
        true,
        true,
        true,
        ["Ann", "Bo"],
        { accepted: false, channel_id: DM },
        null,
        false,
        false,
        null,
      ],
    );
    check(
      "the words are the sender's own first message, sent when they were",
      await q(
        `select m.id = $2 as same_id, m.sender_id = $3 as by, m.from_chapter_id = $4 as speaks_for,
                m.content, m.kind, m.client_message_id = $5 as same_send,
                m.created_at = now() - interval '5 days' as same_time
           from chat_messages m where m.channel_id = $1`,
        [DM, R, ann.user, A, before.client_message_id],
      ),
      [
        {
          same_id: true,
          by: true,
          speaks_for: true,
          content: "hi Bo",
          kind: "text",
          same_send: true,
          same_time: true,
        },
      ],
    );
    check(
      "and only there: the request keeps no copy to outlive a deleted message",
      (await stored(R)).words,
      null,
    );
    const row = async (who) => {
      const [r, ...more] = await dms(who);
      return [
        more.length,
        r.name,
        Number(r.unread_count),
        r.they_wrote,
        r.texts_left,
        r.closed,
        r.latest.read_status,
        r.request_id === R,
      ];
    };
    check(
      "it reads as read for both, and says which request it was",
      [await row(ann), await row(bo)],
      [
        [0, "Bo", 0, false, null, false, "read", true],
        [0, "Ann", 0, true, null, false, null, true],
      ],
    );
    check(
      "nobody is pushed the words, and nobody spent a conversation on it",
      [
        await count(`select 1 from chat_push_dispatches where message_id = $1`, [R]),
        (await one(`select created_by from chat_channels where id = $1`, [DM])).created_by,
      ],
      [1, null],
    );
    check(
      "the request is gone from both lists, and they can write to each other",
      [
        (await sent(ann)).length,
        (await received(bo)).length,
        await reach(ann, bo),
        await reach(bo, ann),
        (await ask(ann, bo, "hi Bo", CLIENT)).channel_id === DM,
        (await start(bo, ann)).channel_id === DM,
      ],
      [0, 0, "open", "open", true, true],
    );
    const said = [];
    for (let n = 0; n < 4; n += 1) said.push(await say(DM, ann));
    said.push(await say(DM, ann, { metadata: { gif: { url: "x" } } }));
    said.push(await say(DM, bo, { kind: "poll" }));
    check(
      "accepting is the reply, so more than three go through, and more than text",
      [said, (await dms(ann))[0].they_wrote],
      [["ok", "ok", "ok", "ok", "ok", "ok"], true],
    );
    await q(`delete from chat_channels where id = $1`, [DM]);
    check(
      "a conversation deleted since leaves nothing to accept, and them in reach",
      [
        (await stored(R)).state,
        await accept(bo, R),
        await reach(ann, bo),
        await ask(ann, bo).then((r) => r.created),
      ],
      ["accepted", null, "open", true],
    );
  });
  await undone(async () => {
    await stop(bo);
    check(
      "someone stopped sees it and can decline or report, not accept",
      [
        (await received(bo)).length,
        await accept(bo, R),
        (await stored(R)).state,
        (await undone(() => report(bo, R))).created,
        await decline(bo, R),
      ],
      [1, { refused: "stopped" }, "waiting", true, true],
    );
  });

  // ── Accepting by writing ──────────────────────────────────────────────────

  await undone(async () => {
    await q(`update members set created_at = now() where user_id = $1`, [
      bo.user,
    ]);
    const answer = await start(bo, ann, 0);
    check(
      "starting one with whoever asked you accepts it, an hour after joining and with the day used up",
      [
        answer.accepted,
        answer.created,
        (await dms(bo)).map((r) => r.latest.content),
        await start(bo, ann).then((r) => r.accepted),
        await count(
          `select 1 from chat_channels where type = 'SHARED_DM' and created_by is not null`,
        ),
      ],
      [true, false, ["hi Bo"], false, 0],
    );
  });
  await undone(async () => {
    await decline(bo, R);
    const answer = await ask(bo, ann, "hello back");
    check(
      "asking back does too, after a decline as well, and hands over the conversation",
      [
        answer.accepted,
        (await dms(bo))[0].channel_id === answer.channel_id,
        (await stored(R)).state,
      ],
      [true, true, "accepted"],
    );
  });
  await undone(async () => {
    await join(bo.user, D, "Secretary");
    const answer = await start(at(bo, D), ann);
    check(
      "from another chapter it is accepted as it stands, beside the one they chose",
      [
        answer.accepted,
        answer.created,
        (await dms(bo)).map((r) => r.request_id === R),
        (await dms(at(bo, D))).map((r) => r.request_id),
        // The other one shows to her once he writes in it.
        (await dms(ann)).map((r) => r.request_id === R),
      ],
      [true, true, [true], [null], [true]],
    );
  });
  await undone(async () => {
    await stop(bo);
    const refused = await start(bo, ann);
    await q(`delete from chat_shared_stops`);
    await block(bo, ann);
    check(
      "a start that is refused accepts nothing",
      [refused, await start(bo, ann), (await stored(R)).state],
      [
        { refused: "stopped" },
        { refused: "not_found", ask_first: false },
        "waiting",
      ],
    );
  });

  // ── An empty conversation from before ─────────────────────────────────────

  await undone(async () => {
    // Opened while they had the same job, with nothing written in it.
    await q(`delete from chat_message_requests`);
    await join(ann.user, A, "Secretary");
    const { channel_id: EMPTY } = await start(ann, bo);
    await join(ann.user, A, "Treasurer");
    const listedBefore = (await dms(ann)).length;
    const refused = await say(EMPTY, ann);
    await q(`select * from hide_direct_message($1, $2, $3)`, [
      EMPTY,
      A,
      ann.user,
    ]);
    const answer = await ask(ann, bo, "hi again", CLIENT);
    check(
      "it takes no words, so asking writes the request and puts the empty one away",
      [
        listedBefore,
        refused,
        answer.created,
        answer.channel_id,
        (await dms(ann)).length,
        (await sent(ann)).map((r) => r.words),
        await say(EMPTY, ann),
        await start(ann, bo),
        (await card(ann, bo))[0].channel_id,
      ],
      [
        1,
        "FR404",
        true,
        undefined,
        0,
        ["hi again"],
        "FR404",
        { refused: "not_found", ask_first: true },
        null,
      ],
    );
    const ok = await accept(bo, answer.request_id);
    check(
      "accepting uses the same one, and shows it to both, hidden or not",
      [
        ok.channel_id === EMPTY,
        (await dms(ann)).map((r) => [r.latest.content, r.hidden]),
        (await dms(bo)).map((r) => [r.latest.content, r.hidden]),
      ],
      [true, [["hi again", false]], [["hi again", false]]],
    );
  });
  await undone(async () => {
    await q(`delete from chat_message_requests`);
    await join(ann.user, A, "Secretary");
    const { channel_id: OPEN } = await start(ann, bo);
    const same = await ask(ann, bo);
    await say(OPEN, ann);
    await join(ann.user, A, "Treasurer");
    const written = await ask(ann, bo);
    check(
      "one in reach, or that somebody wrote in, is where the words go",
      [
        same,
        written,
        await count(`select 1 from chat_message_requests`),
        (await dms(ann)).length,
      ],
      [
        { created: false, accepted: false, channel_id: OPEN },
        { created: false, accepted: false, channel_id: OPEN },
        0,
        1,
      ],
    );
  });

  // ── Writing in a conversation the two already have ────────────────────────

  /** A conversation Bo opened when the two shared a job, and Ann's request. */
  const beside = async (fn) =>
    undone(async () => {
      await q(`delete from chat_message_requests`);
      await join(ann.user, A, "Secretary");
      const { channel_id: channel } = await start(bo, ann);
      await join(ann.user, A, "Treasurer");
      const { request_id: r } = await ask(ann, bo, "hi there", CLIENT);
      await fn(channel, r);
    });
  await beside(async (channel, r) => {
    const early = await wrote(bo, channel);
    const landed = await say(channel, bo, { words: "hey" });
    const both = [(await dms(ann)).length, (await sent(ann)).length];
    const others = [
      await wrote(ann, channel),
      await wrote(eve, channel),
      await wrote(bo, id(98)),
      await wrote({ user: null }, channel),
    ];
    check(
      "writing there accepts it, and nothing short of that does",
      [
        early,
        landed,
        both,
        others,
        await wrote(bo, channel),
        await wrote(bo, channel),
        (await stored(r)).channel_id === channel,
        (await sent(ann)).length,
        (
          await q(
            `select content from chat_messages where channel_id = $1 order by created_at`,
            [channel],
          )
        ).map((m) => m.content),
        (await dms(ann)).map((d) => [d.request_id === r, d.texts_left]),
      ],
      [
        false,
        "ok",
        [1, 1],
        [false, false, false, false],
        true,
        false,
        true,
        0,
        ["hi there", "hey"],
        [[true, null]],
      ],
    );
  });
  await beside(async (channel, r) => {
    // Bo wrote, the request wasn't accepted for it, and Ann's app sent the
    // same words again as a message.
    await say(channel, bo);
    const again = await ask(ann, bo, "hi there", CLIENT);
    await say(channel, ann, { words: "hi there", client: CLIENT });
    const ok = await accept(bo, r);
    check(
      "words already sent there under the same id aren't said twice",
      [
        again.channel_id === channel,
        ok.channel_id === channel,
        await count(
          `select 1 from chat_messages where channel_id = $1 and sender_id = $2`,
          [channel, ann.user],
        ),
      ],
      [true, true, 1],
    );
  });
  await undone(async () => {
    await q(`delete from chat_message_requests`);
    await join(ann.user, D, "Secretary");
    const { channel_id: other } = await start(at(ann, D), bo);
    await say(other, at(ann, D));
    const { request_id: r, created } = await ask(ann, bo);
    await say(other, bo);
    check(
      "in a conversation from another chapter as well: the request is one of its own",
      [
        created,
        await wrote(bo, other),
        (await dms(bo)).length,
        (await stored(r)).channel_id === other,
      ],
      [true, true, 2, false],
    );
  });
  await undone(async () => {
    await q(`delete from chat_message_requests`);
    await join(ann.user, D, "Secretary");
    const { channel_id: other } = await start(at(ann, D), bo);
    await say(other, bo);
    const { request_id: r } = await ask(ann, bo);
    await decline(bo, r, true);
    check(
      "after a decline and a block too, or the sender could tell",
      [
        await say(other, bo),
        await wrote(bo, other),
        (await sent(ann)).length,
        (await dms(ann)).length,
      ],
      ["ok", true, 0, 1],
    );
  });

  // ── Reports ───────────────────────────────────────────────────────────────

  const team = async (reviewer) => call("frapp_reports", reviewer.user);
  await undone(async () => {
    const first = await report(bo, R);
    const again = await report(bo, R);
    check(
      "a report copies the words, declines, and is one however often it is pressed",
      [
        first.created,
        again,
        await report(eve, R),
        await report(ann, R),
        (await stored(R)).state,
        (await received(bo)).length,
      ],
      [true, { id: first.id, created: false }, null, null, "declined", 0],
    );
    check(
      "the team reads it as a request, and neither of the two handles it",
      [
        (await team(dee)).map((r) => [
          r.about,
          r.words,
          r.note,
          r.person_name,
          r.person_chapter_name,
          r.reported_by_name,
          r.reported_by_chapter_name,
          r.channel_id,
          r.message_id,
          r.messages,
          // Or the API would tell a page there is one to remove.
          r.message_gone,
          r.can_stop,
        ]),
        (await team(ann)).length,
        (await team(bo)).length,
      ],
      [
        [
          [
            "request",
            "hi Bo",
            "a note",
            "Ann",
            "Alpha",
            "Bo",
            "Beta",
            null,
            null,
            null,
            true,
            true,
          ],
        ],
        0,
        0,
      ],
    );
    check(
      "its mail says what it is about",
      (await q(`select * from claim_shared_report_mail(5)`)).map((r) => [
        r.id === first.id,
        r.reason,
        r.about,
        r.reporter_chapter_id === B,
      ]),
      [[true, "spam", "request", true]],
    );
    await q(`update chat_message_reports set status = 'reviewed'`);
    check(
      "a new one can be sent once that is closed",
      (await report(bo, R)).created,
      true,
    );
  });
  await undone(async () => {
    await decline(bo, R);
    check(
      "one declined on another device can still be reported",
      (await report(bo, R)).created,
      true,
    );
  });
  check(
    "only a request has nobody's message, and only one about declines has no reporter",
    [
      await attempt(`insert into chat_message_reports (about, reason, reported_sender_id) values ('request', 'other', $1)`, [ann.user]),
      await attempt(`insert into chat_message_reports (reason, reported_sender_id) values ('other', $1)`, [ann.user]),
      await attempt(`insert into chat_message_reports (about, reporter_user_id, reason, reported_sender_id) values ('declines', $2, 'other', $1)`, [ann.user, bo.user]),
      await attempt(`insert into chat_message_reports (about, reporter_user_id, reason, reported_sender_id) values ('else', $2, 'other', $1)`, [ann.user, bo.user]),
      await attempt(`insert into chat_message_reports (about, chapter_id, reporter_user_id, reason, reported_sender_id) values ('request', $3, $2, 'other', $1)`, [ann.user, bo.user, B]),
    ],
    ["23514", "23514", "23514", "23514", "23514"],
  );

  // ── Someone whose requests keep being declined ────────────────────────────

  await undone(async () => {
    const swept = () => call("report_declined_requests");
    await q(`delete from chat_message_requests`);
    const many = [];
    const askMore = async (n, from) => {
      for (let i = 0; i < n; i += 1) {
        const to = await person(`Many ${many.length}`, i % 2 ? B : D, "Risk manager");
        const { request_id: r } = await ask(ann, to, "x", next(), [99, 99, 99]);
        many.push({ to, r });
        await q(
          `update chat_message_requests set sent_at = now() + $3::interval + make_interval(secs => $2) where id = $1`,
          [r, many.length, from],
        );
      }
    };
    await askMore(12, "-1 day");
    // The two oldest are past the last ten.
    for (const n of [0, 1, 8, 9, 10, 11]) await decline(many[n].to, many[n].r);
    const four = await swept();
    await block(many[5].to, ann);
    check(
      "four of the last ten is nothing, and the fifth, a block, is one report",
      [four, await swept(), await swept()],
      [0, 1, 0],
    );
    check(
      "it names nobody but them, and is mailed like the rest",
      [
        (await team(dee)).map((r) => [
          r.about,
          r.words,
          r.reported_by_name,
          r.reported_by_chapter_name,
          r.person_name,
          r.person_chapter_name,
          r.message_gone,
          r.can_stop,
        ]),
        (await team(ann)).length,
        (await q(`select * from claim_shared_report_mail(5)`)).map((r) => [
          r.reason,
          r.about,
          r.reporter_chapter_id,
        ]),
      ],
      [
        [["declines", null, null, null, "Ann", "Alpha", true, true]],
        0,
        [["other", "declines", null]],
      ],
    );
    await q(`update chat_message_reports set status = 'reviewed'`);
    const closed = await swept();
    // The report was made at this transaction's now(), and these come after.
    await askMore(4, "0");
    for (const { to, r } of many.slice(12)) await decline(to, r);
    const fourMore = await swept();
    await askMore(1, "0");
    await decline(many[16].to, many[16].r);
    check(
      "once it is closed only what they send after it counts",
      [closed, fourMore, await swept()],
      [0, 0, 1],
    );
  });

  // ── Deletions ─────────────────────────────────────────────────────────────

  for (const who of [ann, bo]) {
    await undone(async () => {
      await report(bo, R);
      await q(`select anonymize_user($1)`, [who.user]);
      check(
        `${who.name}'s account deleted: the request goes, and the report stays`,
        [
          await count(`select 1 from chat_message_requests`),
          (await sent(ann)).length,
          await count(`select 1 from chat_message_reports`),
        ],
        [0, 0, 1],
      );
    });
  }
  for (const [what, gone] of [
    ["the sender's", A],
    ["the other person's", B],
  ]) {
    await undone(async () => {
      await decline(bo, R);
      await q(`delete from chapters where id = $1`, [gone]);
      const mover = gone === A ? at(ann, D) : ann;
      const them = gone === A ? bo : at(bo, D);
      await join(
        gone === A ? ann.user : bo.user,
        D,
        gone === A ? "Social chair" : "Secretary",
      );
      check(
        `${what} chapter deleted: nobody is shown it, and it can't be sent again`,
        [
          await q(
            `select from_chapter_id is null as sender, to_chapter_id is null as other, state from chat_message_requests`,
          ),
          (await sent(mover)).length,
          (await received(them)).length,
          await reach(mover, them),
          await ask(mover, them),
        ],
        [
          [{ sender: gone === A, other: gone === B, state: "declined" }],
          0,
          0,
          "sent",
          { refused: "already_asked" },
        ],
      );
      const answer = await start(them, mover);
      check(
        "the other person can still write, which is a conversation of its own",
        [
          answer.accepted,
          answer.created,
          (await stored(R)).state,
          (await stored(R)).channel_id,
          await reach(mover, them),
        ],
        [true, true, "accepted", null, "open"],
      );
    });
  }

  // ── What can be stored ────────────────────────────────────────────────────

  check(
    "one for each two people either way round, not for one, only an answer has a time, and only an accepted one has no words",
    [
      await attempt(`insert into chat_message_requests (from_user_id, to_user_id, words, client_message_id) values ($2, $1, 'x', 'x')`, [ann.user, bo.user]),
      await attempt(`insert into chat_message_requests (from_user_id, to_user_id, words, client_message_id) values ($1, $1, 'x', 'x')`, [dee.user]),
      await attempt(`update chat_message_requests set state = 'declined' where id = $1`, [R]),
      await attempt(`update chat_message_requests set state = 'blocked', decided_at = now() where id = $1`, [R]),
      await attempt(`update chat_message_requests set client_message_id = '' where id = $1`, [R]),
      await attempt(`update chat_message_requests set words = null where id = $1`, [R]),
      await attempt(`update chat_message_requests set words = null, state = 'declined', decided_at = now() where id = $1`, [R]),
      await attempt(`update chat_message_requests set state = 'accepted', decided_at = now() where id = $1`, [R]),
    ],
    ["23505", "23514", "23514", "23514", "23514", "23514", "23514", "23514"],
  );

  // ── Who may call what ─────────────────────────────────────────────────────

  const CALLED = [
    "accept_request_by_writing",
    "accept_shared_request",
    "claim_shared_report_mail",
    "decline_shared_request",
    "find_people_between_chapters",
    "open_shared_request",
    "person_between_chapters",
    "report_declined_requests",
    "report_shared_request",
    "send_shared_request",
    "shared_dms",
    "shared_requests_received",
    "shared_requests_sent",
  ];
  const INSIDE = [
    "accept_request_from",
    "lock_people_and_chapters",
    "lock_shared_request",
    "settle_shared_request",
    "shared_request_between",
    "shared_request_stands",
    "shared_seat_pair",
    "shared_start_refusal",
    "signal_shared_requests",
  ];
  const callable = async (who) =>
    (
      await q(
        `select proname from pg_proc
          where pronamespace = 'public'::regnamespace and proname = any ($2)
            and has_function_privilege($1, oid, 'execute') order by proname collate "C"`,
        [who, [...CALLED, ...INSIDE]],
      )
    ).map((r) => r.proname);
  check(
    "the API calls these and nothing else here, and no client calls any",
    [
      await count(
        `select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = any ($1)`,
        [[...CALLED, ...INSIDE]],
      ),
      await callable("service_role"),
      await callable("authenticated"),
      await callable("anon"),
    ],
    [CALLED.length + INSIDE.length, CALLED, [], []],
  );
  check(
    "no client reads or writes the table, or hears its changes",
    [
      ...(await q(
        `select r.who, p.what
           from (values ('anon'), ('authenticated')) r (who)
          cross join (values ('select'), ('insert'), ('update'), ('delete')) p (what)
          where has_table_privilege(r.who, 'public.chat_message_requests', p.what)`,
      )),
      ...(await q(
        `select policyname from pg_policies where tablename = 'chat_message_requests'
         union all
         select pubname from pg_publication_tables where tablename = 'chat_message_requests'`,
      )),
      (
        await one(
          `select relrowsecurity as r from pg_class where oid = 'public.chat_message_requests'::regclass`,
        )
      ).r,
    ],
    [true],
  );
} catch (e) {
  miss();
  console.log(
    `ERR   requests between chapters\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`,
  );
} finally {
  await db.exec("rollback");
}
