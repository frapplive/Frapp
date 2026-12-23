import { db, miss } from "../harness.mjs";

// ─── Functional: the suggestions board (20261223174453, #8869) ──────────────
//
// `spec/behavior/suggestions.md`, on the functions the API calls. The one that
// matters most: what another chapter reads holds no name, no chapter and no
// user id, whoever wrote, commented or upvoted. The rest is what each view
// holds, blocking, merging, the matches, the emails owed, and what a deleted
// account leaves.
console.log("\n=== Functional: the suggestions board (20261223174453) ===");
try {
  const P = "c8869000-0000-4000-8000-0000000000";
  const [NORTH, SOUTH] = [`${P}c1`, `${P}c2`];
  const [ANA, BO, CAM, DEE] = [`${P}e1`, `${P}e2`, `${P}e3`, `${P}e4`];
  const HOME = { [ANA]: NORTH, [BO]: NORTH, [CAM]: SOUTH, [DEE]: SOUTH };
  const fn = async (sql, params) =>
    Object.values((await db.query(sql, params)).rows[0])[0];
  const list = (who, { view = "top", query = null, team = false } = {}) =>
    fn(`select public.suggestion_list($1, $2, $3, $4, $5, 50, 0)`, [
      HOME[who],
      who,
      team,
      view,
      query,
    ]);
  const read = (who, id, team = false) =>
    fn(`select public.suggestion_read($1, $2, $3, $4)`, [
      id,
      HOME[who],
      who,
      team,
    ]);
  const matches = (who, text) =>
    fn(`select public.suggestion_matches($1, $2, false, $3, 3)`, [
      HOME[who],
      who,
      text,
    ]);
  const post = (who, title, details = null, limit = 10) =>
    fn(`select public.suggestion_create($1, $2, $3, $4, $5)`, [
      HOME[who],
      who,
      title,
      details,
      limit,
    ]);
  const upvote = (who, id) =>
    db.query(
      `insert into suggestion_upvotes (suggestion_id, user_id, chapter_id) values ($1, $2, $3)`,
      [id, who, HOME[who]],
    );
  const say = (who, id, body, at, team = false) =>
    db.query(
      `insert into suggestion_comments (suggestion_id, chapter_id, author_id, body, from_team, created_at)
       values ($1, $2, $3, $4, $5, now() + $6::interval)`,
      [id, HOME[who], who, body, team, at],
    );
  const titles = (page) => page.items.map((item) => item.title);
  // Every id, name and chapter of North's that must not reach South.
  const northIn = (value) =>
    [ANA, BO, NORTH, "Ana", "Annie", "Bo Tier", "North"].filter((secret) =>
      JSON.stringify(value).includes(secret),
    );

  await db.query(
    `insert into chapters (id, name, university) values ($1, 'North Tier', 'ST'), ($2, 'South Tier', 'ST')`,
    [NORTH, SOUTH],
  );
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id) values
       ($1, 'sb-1@example.com', 'Ana Tier', gen_random_uuid()),
       ($2, 'sb-2@example.com', 'Bo Tier', gen_random_uuid()),
       ($3, 'sb-3@example.com', 'Cam Tier', gen_random_uuid()),
       ($4, 'sb-4@example.com', 'Dee Tier', gen_random_uuid())`,
    [ANA, BO, CAM, DEE],
  );
  await db.query(
    `insert into members (user_id, chapter_id, nickname) values ($1, $2, 'Annie'), ($3, $2, null)`,
    [ANA, NORTH, BO],
  );

  const pin = await post(ANA, "Pin messages in a channel", "Dates get buried");
  const dark = await post(CAM, "A lighter background");
  await upvote(BO, pin);
  await upvote(CAM, pin);
  await say(CAM, pin, "We need this too", "1 minute");
  await say(BO, pin, "Same here", "2 minutes");
  await say(CAM, pin, "Even two pins would do", "3 minutes");
  await say(ANA, pin, "Three, please", "4 minutes");

  const own = await read(BO, pin);
  const other = await read(DEE, pin);
  const otherList = await list(DEE);
  const team = await read(DEE, pin, true);
  const unansweredBefore = (await list(DEE, { view: "unanswered", team: true }))
    .unanswered;
  await say(DEE, pin, "We're on it", "5 minutes", true);
  const answered = await read(BO, pin);
  const unansweredAfter = await list(DEE, { view: "unanswered", team: true });
  const peek = await list(DEE, { view: "unanswered" });

  const search = {
    prefix: titles(await list(DEE, { query: "mess chan" })),
    comment: titles(await list(DEE, { query: "two pins" })),
    none: titles(await list(DEE, { query: "payments" })),
  };
  const found = {
    same: (await matches(DEE, "Let us pin a message to the channel")).map(
      (item) => item.title,
    ),
    oneWord: (await matches(DEE, "Mute a channel for a while")).length,
    empty: (await matches(DEE, "the")).length,
  };

  const foundRows = await matches(DEE, "Let us pin a message to the channel");
  const searchRows = await list(DEE, { query: "pin" });

  const hide = (who, person, from) =>
    db.query(
      `insert into suggestion_blocks (blocker_user_id, blocked_user_id, chapter_id) values ($1, $2, $3)`,
      [who, person, from],
    );
  // Ana hides Cam's posts through the board; Bo hides Ana's through chat.
  await hide(ANA, CAM, SOUTH);
  await db.query(
    `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id) values ($1, $2, $3)`,
    [NORTH, BO, ANA],
  );
  const blocked = {
    list: titles(await list(ANA)),
    thread: (await read(ANA, pin)).thread.length,
    count: (await read(ANA, pin)).comments,
    direct: await read(ANA, dark),
    byChat: titles(await list(BO)),
    team: titles(await list(ANA, { team: true })).length,
  };

  const double = await post(DEE, "Keep a message at the top", "Like a notice");
  await upvote(CAM, double);
  const merged = await fn(`select public.suggestion_merge($1, $2)`, [
    double,
    pin,
  ]);
  const again = await fn(`select public.suggestion_merge($1, $2)`, [
    double,
    pin,
  ]);
  const into = await read(DEE, double);

  await db.query(`update suggestions set state = 'built' where id = $1`, [pin]);
  const built = {
    top: titles(await list(DEE)),
    yours: titles(await list(DEE, { view: "yours" })),
  };
  await db.query(`update suggestions set state = 'removed' where id = $1`, [
    dark,
  ]);
  const removed = [await read(CAM, dark), (await list(CAM)).total];

  const report = (text) =>
    db
      .query(
        `insert into suggestion_reports (suggestion_id, about_id, chapter_id, reporter_user_id, reported_user_id, reported_text, reason)
         values ($1, $1, $2, $3, $4, $5, 'spam')`,
        [pin, SOUTH, CAM, ANA, text],
      )
      .then(
        () => "kept",
        (error) => error.code,
      );
  const reports = [
    await report("Pin messages in a channel"),
    await report("Pin messages in a channel"),
  ];
  const claim = () =>
    fn(`select public.claim_suggestion_mail(10, null)`, []).then((mail) =>
      mail.map((m) => [m.kind, m.title, m.by, m.chapter_name, m.attempts]),
    );
  const mail = await claim();
  const mailAgain = await claim();

  const told = async (upvoters, except) =>
    (
      await fn(`select public.suggestion_audience($1, $2, $3)`, [
        pin,
        upvoters,
        except,
      ])
    ).map((group) => [group.chapter_id, group.user_ids]);
  // Bo upvoted it and has since blocked Ana in chat, so can't open it.
  const hidden = await told(true, DEE);
  await db.query(
    `delete from chat_member_blocks where blocker_user_id = $1 and blocked_user_id = $2`,
    [BO, ANA],
  );
  const audience = {
    writer: await told(false, DEE),
    // Cam upvoted and has no member row left in South.
    all: await told(true, DEE),
    self: await told(false, ANA),
  };

  const limited = await post(CAM, "One too many", null, 1);

  // Eve is in both chapters. Cam knows her at South and hides her in chat
  // there; what she posts from North, unnamed, is somebody else's to Cam.
  const EVE = `${P}e5`;
  await db.query(
    `insert into users (id, email, display_name, supabase_auth_id)
     values ($1, 'sb-5@example.com', 'Eve Tier', gen_random_uuid())`,
    [EVE],
  );
  await db.query(
    `insert into members (user_id, chapter_id) values ($1, $2), ($1, $3)`,
    [EVE, NORTH, SOUTH],
  );
  const from = (chapter, title) => {
    HOME[EVE] = chapter;
    return post(EVE, title);
  };
  const eveNorth = await from(NORTH, "Agenda templates");
  const eveSouth = await from(SOUTH, "Louder reminders");
  await say(EVE, eveNorth, "From the other chapter", "1 minute");
  const numbers = (await read(CAM, eveNorth)).thread.map((said) => said.person);
  await db.query(
    `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id) values ($1, $2, $3)`,
    [SOUTH, CAM, EVE],
  );
  const twoChapters = {
    numbers,
    south: await read(CAM, eveSouth),
    north: (await read(CAM, eveNorth))?.title,
    northName: (await read(CAM, eveNorth))?.author,
    thread: (await read(CAM, eveNorth))?.thread.length,
  };

  // Bo's takes in Dee's, which had taken in Cam's. Bo then deletes it.
  const first = await post(BO, "Export the calendar");
  const second = await post(DEE, "Calendar export", "As a file");
  const third = await post(CAM, "Save the calendar");
  // The oldest one stays. Made in the same millisecond, their random ids would
  // pick it instead.
  await db.query(
    `update suggestions set created_at = created_at - interval '1 minute' where id = $1`,
    [second],
  );
  await say(ANA, first, "Yes to this", "1 minute");
  await db.query(`select public.suggestion_merge($1, $2)`, [third, second]);
  await db.query(`select public.suggestion_merge($1, $2)`, [second, first]);
  const remove = (who, id) =>
    fn(`select public.suggestion_delete($1, $2)`, [id, who]);
  const notTheirs = await remove(DEE, first);
  const notMerged = await remove(DEE, second);
  const deletes = await remove(BO, first);
  const kept = await read(DEE, second);
  const deleted = {
    answers: [notTheirs, notMerged, deletes],
    old: await read(BO, first),
    title: kept.title,
    state: kept.state,
    upvotes: kept.upvotes,
    thread: kept.thread.map((said) => said.body),
    link: (await read(CAM, third))?.id === second,
    alone: [await remove(DEE, second), (await read(CAM, third))?.title],
  };

  // Dee hides Ana's posts too, and Ana still hides Cam's.
  await hide(DEE, ANA, NORTH);
  await db.query(
    `update users set deleted_at = now(), display_name = 'Deleted User' where id = $1`,
    [ANA],
  );
  const gone = {
    author: (await list(CAM, { team: true, query: "pin" })).items[0]?.author
      .name,
    upvotes: (await read(CAM, pin)).upvotes,
    blocks: (
      await db.query(`select blocker_user_id from suggestion_blocks`)
    ).rows.map((row) => row.blocker_user_id),
    stillHidden: await read(DEE, pin),
  };
  const granted = (
    await db.query(
      `select r.rolname, p.proname from pg_proc p cross join pg_roles r
        where p.pronamespace = 'public'::regnamespace
          and (p.proname like 'suggestion\\_%' or p.proname = 'claim_suggestion_mail')
          and r.rolname in ('anon', 'authenticated')
          and has_function_privilege(r.oid, p.oid, 'execute')`,
    )
  ).rows.length;

  const checks = [
    {
      name: "your own chapter sees names, by nickname, and yourself first",
      got: [
        own.author.name,
        own.own_chapter_upvoters.map((person) => person.name),
        own.own_chapter_upvotes,
        own.upvotes,
        own.chapters,
      ],
      want: ["Annie", ["Bo Tier", "Annie"], 2, 3, null],
    },
    {
      name: "another chapter gets no name, no chapter and no user id",
      got: [
        northIn([other, otherList, foundRows, searchRows]),
        other.author,
        other.own_chapter_upvoters.map((person) => person.name),
        other.thread.map((said) => said.author?.name ?? null),
      ],
      // Dee is in South with Cam, whose upvote and comments keep their name.
      want: [[], null, ["Cam Tier"], ["Cam Tier", null, "Cam Tier", null]],
    },
    {
      name: "one thread tells unnamed people apart, the writer as 0",
      got: other.thread.map((said) => said.person),
      want: [1, 2, 1, 0],
    },
    {
      name: "Frapp's team sees names, chapters and the count from each",
      got: [
        team.author.name,
        team.author.chapter_name,
        team.upvote_chapters,
        team.chapters,
      ],
      want: [
        "Ana Tier",
        "North Tier",
        2,
        [
          { name: "North Tier", upvotes: 2 },
          { name: "South Tier", upvotes: 1 },
        ],
      ],
    },
    {
      name: "an answer is Frapp's, never the person's, and clears Unanswered",
      got: [
        answered.answered,
        answered.thread.at(-1).from_team,
        answered.thread.at(-1).author,
        unansweredBefore,
        unansweredAfter.unanswered,
        titles(unansweredAfter),
        titles(peek),
        peek.unanswered,
      ],
      want: [true, true, null, 2, 1, ["A lighter background"], [], null],
    },
    {
      name: "search takes half-typed words and reads comments",
      got: search,
      want: {
        prefix: ["Pin messages in a channel"],
        comment: ["Pin messages in a channel"],
        none: [],
      },
    },
    {
      name: "the form finds the same idea, not one shared word",
      got: found,
      want: { same: ["Pin messages in a channel"], oneWord: 0, empty: 0 },
    },
    {
      name: "a blocked person's posts go from lists, threads and links, never for the team",
      got: blocked,
      want: {
        list: ["Pin messages in a channel"],
        thread: 3,
        count: 3,
        direct: null,
        byChat: ["A lighter background"],
        team: 2,
      },
    },
    {
      name: "a merge moves upvotes once each and keeps the words as a comment",
      got: [
        merged,
        again,
        into.id === pin,
        into.upvotes,
        into.thread.find((said) => said.body.startsWith("Keep a"))?.body,
      ],
      want: [
        true,
        false,
        true,
        4,
        "Keep a message at the top\n\nLike a notice",
      ],
    },
    {
      name: "a built one leaves Top and stays in Yours; a removed one is gone",
      got: [built, removed],
      want: [
        {
          top: ["A lighter background"],
          yours: ["Pin messages in a channel"],
        },
        [null, 1],
      ],
    },
    {
      name: "the team is emailed once for each suggestion and report still up",
      got: [mail, mailAgain],
      want: [
        [
          [
            "suggestion",
            "Pin messages in a channel",
            "Ana Tier",
            "North Tier",
            1,
          ],
          ["report", "Pin messages in a channel", "Cam Tier", "South Tier", 1],
        ],
        [],
      ],
    },
    {
      name: "an answer tells the writer, a build the upvoters too, never someone who left",
      got: audience,
      want: { writer: [[NORTH, [ANA]]], all: [[NORTH, [ANA, BO]]], self: [] },
    },
    {
      name: "tells no upvoter who hid its writer that it's built",
      got: hidden,
      want: [[NORTH, [ANA]]],
    },
    { name: "the daily limit refuses the next one", got: limited, want: null },
    {
      name: "the same words are reported once by the same person",
      got: reports,
      want: ["kept", "23505"],
    },
    {
      name: "someone in two chapters is two people, to a number and to a block",
      got: twoChapters,
      want: {
        numbers: [1],
        south: null,
        north: "Agenda templates",
        northName: null,
        thread: 0,
      },
    },
    {
      name: "deleting one leaves what others had merged into it, with every upvote and comment",
      got: deleted,
      want: {
        answers: [false, false, true],
        old: null,
        title: "Calendar export",
        state: "open",
        upvotes: 2,
        thread: ["Save the calendar", "Yes to this"],
        link: true,
        alone: [true, "Save the calendar"],
      },
    },
    {
      name: "a deleted account leaves its words, unnamed, and the blocks on it, and no upvote or block of its own",
      got: gone,
      want: {
        author: "Deleted User",
        upvotes: 3,
        blocks: [DEE],
        stillHidden: null,
      },
    },
    { name: "no signed-in role runs the functions", got: granted, want: 0 },
  ];
  for (const { name, got, want } of checks) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) miss();
    console.log(
      `${ok ? "OK   " : "MISS "} ${name}${ok ? "" : `\n        ↳ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`,
    );
  }
} catch (error) {
  miss();
  console.log(`ERR   the suggestions board tier threw: ${error.message}`);
}
