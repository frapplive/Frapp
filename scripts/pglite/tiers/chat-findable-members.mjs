import { db, miss } from "../harness.mjs";

// ─── Functional: a member chooses to be found by other chapters ─────────────
// (members_can_be_found.sql)
//
// `spec/behavior/chat/between-chapters.md` § Who can write to whom, on the
// functions the API calls:
//
//   - whose switch can be turned on, and that a switch means nothing for anyone
//     else;
//   - that a member with no job is never told of an officer, a council or a
//     chapter who didn't choose it, by any read or write;
//   - who finds whom, by name, and what they may do;
//   - what turning it off, leaving and coming back do;
//   - that a role held by too many is on nobody's tag;
//   - who may call what.
console.log("\n=== Functional: members who choose to be found ===");

const id = (end) => `c9343000-0000-4000-8000-${String(end).padStart(12, "0")}`;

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
  (await one(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as r`, args)).r;
/** The rows of one. */
const rows = (fn, ...args) =>
  q(`select * from ${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")})`, args);
/** Runs `fn` and takes back everything it wrote. */
const undone = async (fn) => {
  await db.exec("savepoint undone");
  try {
    return await fn();
  } finally {
    await db.exec("rollback to savepoint undone; release savepoint undone");
  }
};

try {
  await db.exec("begin");
  await db.exec(`
    create schema if not exists realtime;
    create or replace function realtime.send(
      payload jsonb, event text, topic text, private boolean default true
    ) returns void language sql as $$ select $$;
  `);

  // ── The school ────────────────────────────────────────────────────────────

  let made = 100;
  const next = () => id((made += 1));
  const school = async (name, short) => {
    const s = next();
    await q(`insert into schools (id, name, short_name, status) values ($1, $2, $3, 'verified')`, [s, name, short]);
    return s;
  };
  const link = (s, c, primary = true) =>
    q(`insert into school_chapters (school_id, chapter_id, status, is_primary) values ($1, $2, 'active', $3)`, [
      s,
      c,
      primary,
    ]);
  const vouch = async (s, c) => {
    const { name } = await one(`select name from chapters where id = $1`, [c]);
    await q(`select * from check_school_chapter($1, $2, $3, null, null)`, [s, c, name]);
  };
  const chapter = async (name, s, checked = true) => {
    const c = next();
    await q(`insert into chapters (id, name, university) values ($1, $2, 'TT')`, [c, name]);
    // The one a trigger gives every member, as in a real chapter.
    await role(c, "Everyone");
    await link(s, c);
    if (checked) await vouch(s, c);
    return c;
  };
  const SYSTEM = {
    President: "PRESIDENT",
    Member: "MEMBER",
    "New Member": "NEW_MEMBER",
    Alumni: "ALUMNI",
    Everyone: "EVERYONE",
  };
  const ALLOWS = {
    President: ["*"],
    Delegate: ["members:view", "council:chapters_manage"],
  };
  const role = async (c, name) => {
    await q(
      `insert into roles (chapter_id, name, system_key, permissions) values ($1, $2, $3, $4)
       on conflict (chapter_id, name) do nothing`,
      [c, name, SYSTEM[name] ?? null, ALLOWS[name] ?? ["members:view"]],
    );
    return (await one(`select id from roles where chapter_id = $1 and name = $2`, [c, name])).id;
  };
  const give = async (who, ...names) =>
    q(`update members set role_ids = $3 where user_id = $1 and chapter_id = $2`, [
      who.user,
      who.c,
      await Promise.all(names.map((name) => role(who.c, name))),
    ]);
  const join = async (who, ...names) => {
    await q(`insert into members (user_id, chapter_id, created_at) values ($1, $2, '2026-01-01')`, [who.user, who.c]);
    await give(who, ...names);
    return who;
  };
  const ring = (who, name) =>
    q(
      `insert into user_release_rings (user_id, ring) values ($1, $2)
       on conflict (user_id) do update set ring = excluded.ring`,
      [who.user, name],
    );
  const person = async (name, c, ...names) => {
    const who = { user: next(), c, name };
    await q(`insert into users (id, supabase_auth_id, email, display_name) values ($1, $1, $2, $3)`, [
      who.user,
      `${who.user}@found.test`,
      name,
    ]);
    await ring(who, "beta");
    return join(who, ...names);
  };
  const at = (who, c) => ({ ...who, c });

  const TECH = await school("Test Tech", "TT");
  const OTHER = await school("Other State", "OS");
  const [A, B, D] = [
    await chapter("Alpha", TECH),
    await chapter("Beta", TECH),
    await chapter("Delta", TECH),
  ];
  const UNCHECKED = await chapter("Upsilon", TECH, false);
  const FAR = await chapter("Far", OTHER);
  const COUNCIL = next();
  await q(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype, council_verified_at)
     values ($1, 'IFC', 'TT', 'council', 'ifc', 'open_bidding', $2, 'council', now())`,
    [COUNCIL, TECH],
  );

  // Alpha looks, and Beta is looked at.
  const ann = await person("Ann Reyes", A, "Social chair", "Member");
  const pat = await person("Pat Moss", A, "Member");
  const bo = await person("Bo Li", B, "Member");
  const boris = await person("Boris Quinn", B, "Member");
  const oscar = await person("Oscar Vale", B, "Social chair", "Member");
  const sue = await person("Sue Park", B, "Secretary", "Member");
  const dee = await person("Dee Hart", D, "Member");
  const kim = await person("Kim Ode", COUNCIL, "Delegate");
  const far = await person("Fay Bond", FAR, "Member");
  const nobody = { user: id(99), c: B };

  // ── What each person can do ───────────────────────────────────────────────

  const setting = async (who) => (await rows("chat_findable_setting", who.user, who.c))[0];
  const turn = async (who, on) => (await rows("set_chat_findable", who.user, who.c, on))[0] ?? null;
  const standing = (who) => call("chat_finder_standing", who.c, who.user);
  const told = (who) => call("shared_finder_state", who.c, who.user);
  const reach = (from, to) => call("chat_reach", from.user, from.c, to.user, to.c);
  const find = (who, words, limit = 20) =>
    rows("find_people_between_chapters", who.user, who.c, words, null, limit);
  const names = async (who, words) => (await find(who, words)).map((r) => r.name);
  const page = (who, c) => rows("find_people_between_chapters", who.user, who.c, null, c, 500);
  const chapters = async (who) =>
    (await rows("find_chapters_between", who.user, who.c)).map((r) => r.name);
  const card = async (viewer, who) =>
    (await rows("person_between_chapters", viewer.user, viewer.c, who.user, who.c))[0] ?? null;
  const ask = (from, to, words = "Hello", limits = [10, 30, 3], client = next()) =>
    call("send_shared_request", from.user, from.c, to.user, to.c, words, client, 20, 24, ...limits);
  const start = (from, to) => call("start_shared_dm", from.user, from.c, to.user, to.c, 20, 24);
  const accept = (who, r) => call("accept_shared_request", who.user, who.c, r);
  const decline = (who, r) => call("decline_shared_request", who.user, who.c, r, false);
  const sent = (who) => rows("shared_requests_sent", who.c, who.user);
  const received = (who) => rows("shared_requests_received", who.c, who.user);
  const say = (channel, who) =>
    q(
      `insert into chat_messages (channel_id, sender_id, from_chapter_id, content, created_at)
       values ($1, $2, $3, 'hi', clock_timestamp()) returning id`,
      [channel, who.user, who.c],
    );
  const stop = (who) => q(`insert into chat_shared_stops (user_id) values ($1)`, [who.user]);
  const leave = (who) =>
    q(`delete from members where user_id = $1 and chapter_id = $2`, [who.user, who.c]);
  const isOn = async (who) =>
    (await q(`select 1 from chat_findable_members where user_id = $1 and chapter_id = $2`, [who.user, who.c]))
      .length === 1;
  /** Writes the row the setting would have refused. */
  const force = (who) =>
    q(`insert into chat_findable_members (user_id, chapter_id) values ($1, $2) on conflict do nothing`, [
      who.user,
      who.c,
    ]);

  // ── The switch ────────────────────────────────────────────────────────────

  const offer = (over = {}) => ({ offered: true, findable: false, schools: ["TT"], officer: false, ...over });
  const NO_OFFER = { offered: false, findable: false, schools: [], officer: false };
  check(
    "it is off for everyone, offered to a member and an officer, and only an officer is told officers find them",
    [
      (await q(`select count(*)::int as n from chat_findable_members`))[0].n,
      await setting(pat),
      await setting(ann),
    ],
    [0, offer(), offer({ officer: true })],
  );
  const everyone = [ann, pat, bo, boris, oscar, sue, dee, kim, far];
  check(
    "with it off, no member with no job finds anyone or is told anything",
    await Promise.all(
      [pat, bo, dee].map(async (who) => [
        await standing(who),
        await names(who, "bo"),
        await names(who, "social"),
        await chapters(who),
        (await Promise.all(everyone.map((to) => reach(who, to)))).every((r) => r === "none"),
      ]),
    ),
    Array(3).fill(["none", [], [], [], true]),
  );

  const REFUSED = {
    "a new member": () => person("Refused", B, "New Member"),
    "someone who is a member and a new member": () => person("Refused", B, "Member", "New Member"),
    "an alum": () => person("Refused", B, "Alumni"),
    "an officer who is an alum": () => person("Refused", B, "Secretary", "Alumni"),
    "someone with a role of the chapter's own and no other": () => person("Refused", B, "Pledge"),
    "a member whose roles show them nobody": async () => {
      const who = await person("Refused", B, "Member");
      await q(`update roles set permissions = '{}' where chapter_id = $1`, [B]);
      return who;
    },
    "a council's member": () => person("Refused", COUNCIL, "Member"),
    "a member of a chapter nobody checked": () => person("Refused", UNCHECKED, "Member"),
    "someone Frapp stopped": async () => {
      const who = await person("Refused", B, "Member");
      await stop(who);
      return who;
    },
    "someone on the stable ring": async () => {
      const who = await person("Refused", B, "Member");
      await ring(who, "stable");
      return who;
    },
    "someone who isn't in the chapter": async () => at(await person("Refused", B, "Member"), A),
  };
  for (const [kind, make] of Object.entries(REFUSED)) {
    await undone(async () => {
      await turn(pat, true);
      const who = await make();
      const before = [await setting(who), await turn(who, true), await isOn(who)];
      const member = kind !== "someone who isn't in the chapter";
      // The row is there now, as it is for someone who stopped being allowed.
      if (member) await force(who);
      const after = [
        ...(await names(ann, "refused")),
        ...(await names(pat, "refused")),
        await reach(ann, who),
        await reach(pat, who),
        await reach(who, pat),
        await told(who),
        (await setting(who)).schools,
        (await turn(who, false))?.findable,
        await isOn(who),
      ];
      check(
        `${kind} can't turn it on, isn't found though it is on, and can turn it off`,
        [before, after],
        [[NO_OFFER, null, false], ["none", "none", "none", "none", [], false, false]],
      );
    });
  }
  await undone(async () => {
    const before = [await setting(kim), await turn(kim, true), await isOn(kim)];
    await force(kim);
    await turn(pat, true);
    check(
      "a council's officer can't either, and a member with no job doesn't find them",
      [before, await reach(pat, kim), await names(pat, "kim"), await reach(kim, pat), (await setting(kim)).schools],
      [[NO_OFFER, null, false], "none", [], "none", []],
    );
  });
  await undone(async () => {
    const officer = await person("Una Voss", UNCHECKED, "President");
    await force(officer);
    check(
      "an officer whose chapter isn't checked is told so, and on or not it lets nobody find them",
      [await standing(officer), await told(officer), await setting(officer), await reach(ann, officer)],
      ["unchecked", "unchecked", offer({ findable: true, schools: [] }), "none"],
    );
  });
  await undone(async () => {
    const treasurer = await person("Tia Rowe", B, "Treasurer");
    check(
      "someone who does a job can turn it on with no Member role, and both can be repeated",
      [
        await turn(treasurer, true),
        await turn(treasurer, true),
        await turn(treasurer, false),
        await turn(treasurer, false),
        await turn(at(treasurer, A), false),
      ],
      [
        offer({ findable: true, officer: true }),
        offer({ findable: true, officer: true }),
        offer({ officer: true }),
        offer({ officer: true }),
        NO_OFFER,
      ],
    );
  });
  await undone(async () => {
    await link(OTHER, B, false);
    await vouch(OTHER, B);
    check(
      "a chapter checked at two schools names both, and its people are found at both",
      [
        (await turn(bo, true)).schools,
        (await turn(far, true)).schools,
        await reach(far, bo),
        await reach(bo, far),
      ],
      [["OS", "TT"], ["OS"], "request", "request"],
    );
  });

  // ── Who finds whom ────────────────────────────────────────────────────────

  for (const who of [pat, bo, boris, sue]) await turn(who, true);
  // An officer of one chapter who is an ordinary member of another, and lets
  // people find them only there.
  const two = await person("Tomas Ibe", B, "Treasurer");
  await join(at(two, D), "Member");
  await turn(at(two, D), true);

  check(
    "a member with no job who is on is told only that they can look, never `people`",
    [await standing(pat), await told(pat), await standing(ann), await told(ann)],
    ["people", "none", "open", "open"],
  );
  // The API works out `finds_people` from the setting and the wire's finder.
  const findsPeople = async (who) => {
    const { findable, schools } = await setting(who);
    return (await told(who)) === "open" || (findable && schools.length > 0);
  };
  check(
    "what the API says of finding people is what the database allows",
    await Promise.all(everyone.map(findsPeople)),
    await Promise.all(everyone.map(async (who) => ["open", "people"].includes(await standing(who)))),
  );
  check(
    "they find people who are on, a switched-on officer with their role among them",
    [
      (await find(pat, "bo l")).map((r) => [r.name, r.title, r.jobs, r.chapter_name, r.reach]),
      (await find(pat, "sue")).map((r) => [r.name, r.title, r.reach]),
      (await card(pat, sue)).title,
    ],
    [
      [["Bo Li", null, null, "Beta", "request"]],
      [["Sue Park", "Secretary", "request"]],
      "Secretary",
    ],
  );
  const everyWay = async (who, to) => [
    await reach(who, to),
    (await find(who, to.name ?? "nobody")).filter((r) => r.chapter_id === to.c).map((r) => r.name),
    await card(who, to),
    await start(who, to),
    await ask(who, to),
  ];
  const AS_NOBODY = [
    "none",
    [],
    null,
    { refused: "not_found", ask_first: false },
    { refused: "not_found" },
  ];
  for (const [kind, to] of [
    ["an officer who isn't on", oscar],
    ["a council's officer", kim],
    ["a member who isn't on", dee],
    ["an officer here who is on only in another chapter", two],
    ["a member who is on at another school", (await turn(far, true), far)],
    ["nobody at all", nobody],
  ]) {
    check(
      `to them ${kind} isn't there, by search, card, a start or a request`,
      await undone(() => everyWay(pat, to)),
      AS_NOBODY,
    );
  }
  check(
    "someone in two chapters is found only in the one they chose, with no role they have in the other",
    (await find(pat, "tomas")).map((r) => [r.chapter_name, r.title, r.reach]),
    [["Delta", null, "request"]],
  );
  check(
    "they get no list of chapters or councils, and no chapter's page, a real one or not",
    [
      await chapters(pat),
      await page(pat, B),
      await page(pat, COUNCIL),
      await page(pat, id(98)),
      await rows("find_chapters_between", pat.user, pat.c, B),
      await rows("find_people_between_chapters", pat.user, pat.c, "sue", B, 20),
    ],
    [[], [], [], [], [], []],
  );
  check(
    "a job or a role finds them nobody, and finds an officer whoever has it",
    [
      await names(pat, "secretary"),
      await names(pat, "sue secretary"),
      await names(pat, "social"),
      await names(ann, "secretary"),
      await names(ann, "sue secretary"),
    ],
    [[], [], [], ["Sue Park"], ["Sue Park"]],
  );
  check(
    "two letters are a whole name to them and a start to an officer, and three a start to both",
    [
      await names(pat, "bo"),
      await names(pat, "li"),
      await names(pat, "qu"),
      await names(pat, "bo q"),
      await names(pat, "qu bo"),
      await names(pat, "bor"),
      await names(pat, "bo lix"),
      await names(pat, "b"),
      await names(ann, "bo"),
      await names(ann, "b"),
    ],
    [["Bo Li"], ["Bo Li"], [], [], [], ["Boris Quinn"], [], [], ["Bo Li", "Boris Quinn"], []],
  );
  await undone(async () => {
    await join(at(pat, D), "Member");
    check(
      "their switch is for one chapter: from another where it is off they find nobody",
      [
        await standing(at(pat, D)),
        await names(at(pat, D), "boris"),
        await reach(at(pat, D), bo),
        (await turn(at(pat, D), false)).findable,
        await isOn(pat),
      ],
      ["none", [], "none", false, true],
    );
  });

  check(
    "an officer finds officers as before and members who are on, who have no role or job",
    [
      (await page(ann, B)).map((r) => [r.name, r.title, r.jobs, r.reach]).sort(),
      (await page(ann, D)).map((r) => [r.name, r.title, r.jobs, r.reach]),
      await chapters(ann),
    ],
    [
      [
        ["Bo Li", null, null, "request"],
        ["Boris Quinn", null, null, "request"],
        ["Oscar Vale", "Social chair", ["social chair"], "open"],
        ["Sue Park", "Secretary", ["secretary"], "request"],
        ["Tomas Ibe", "Treasurer", ["treasurer"], "request"],
      ],
      [["Tomas Ibe", null, null, "request"]],
      ["Beta", "Delta", "IFC"],
    ],
  );
  check(
    "a council's officer finds officers and no member",
    [
      (await page(kim, B)).map((r) => r.name).sort(),
      await page(kim, D),
      await reach(kim, bo),
      await reach(kim, sue),
      await names(kim, "boris"),
      await reach(bo, kim),
    ],
    [["Oscar Vale", "Sue Park", "Tomas Ibe"], [], "none", "request", [], "none"],
  );
  await undone(async () => {
    await q(
      `insert into users (id, supabase_auth_id, email, display_name)
       select ('c9343999-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
              ('c9343999-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, n || '@many.test', 'Aaron ' || n
         from generate_series(1, 150) n`,
    );
    await q(
      `insert into members (user_id, chapter_id, role_ids)
       select id, $1, array[$2::uuid] from users where email like '%@many.test'`,
      [B, await role(B, "Member")],
    );
    await q(`insert into user_release_rings (user_id, ring) select id, 'beta' from users where email like '%@many.test'`);
    await q(`insert into chat_findable_members (user_id, chapter_id) select id, $1 from users where email like '%@many.test'`, [B]);
    const all = await page(ann, B);
    check(
      "a page holds a whole chapter, the ones with a role first",
      [all.length, all.slice(0, 3).map((r) => r.title !== null), all.slice(3).some((r) => r.title !== null)],
      [155, [true, true, true], false],
    );
  });

  // ── Asking ────────────────────────────────────────────────────────────────

  await undone(async () => {
    const asked = await ask(pat, bo);
    check(
      "one member asks another: sent to one, open to the other, and it waits for them",
      [
        asked.created,
        await reach(pat, bo),
        await reach(bo, pat),
        (await sent(pat)).map((r) => [r.name, r.title]),
        (await received(bo)).map((r) => [r.name, r.title]),
        (await ask(pat, bo)).refused,
      ],
      [true, "sent", "open", [["Bo Li", null]], [["Pat Moss", null]], "already_asked"],
    );
    /** Everything the one who asked can see of it. */
    const seen = async () => [
      await reach(pat, bo),
      await sent(pat),
      await card(pat, bo),
      await find(pat, "bo li"),
      await ask(pat, bo),
      await start(pat, bo),
      await rows("shared_dms", pat.c, pat.user),
    ];
    const waiting = await undone(seen);
    const blocked = await undone(async () => {
      await q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [bo.user, pat.user]);
      return seen();
    });
    const declined = await undone(async () => {
      await decline(bo, asked.request_id);
      return seen();
    });
    check("a block or a decline looks to them like waiting", [blocked, declined], [waiting, waiting]);
  });
  check(
    "their limits are an officer's",
    await undone(async () => [
      (await ask(pat, bo, "x", [10, 30, 1])).created,
      (await ask(pat, boris, "x", [10, 30, 1])).refused,
      (await ask(pat, boris, "x", [1, 30, 3])).refused,
      (await ask(pat, nobody, "x", [1, 30, 3])).refused,
      (await start(pat, bo)).refused,
    ]),
    [true, "request_chapter_limit", "request_daily_limit", "request_daily_limit", "not_found"],
  );
  await undone(async () => {
    await q(`update members set created_at = now() where user_id = $1`, [pat.user]);
    check(
      "in their first day they can't ask, whoever it is",
      [await ask(pat, bo), await ask(pat, oscar), await ask(pat, nobody)],
      Array(3).fill({ refused: "too_new" }),
    );
  });
  await undone(async () => {
    await q(
      `insert into push_tokens (user_id, token, opens_shared_direct) values ($1, 'old-phone', true)`,
      [bo.user],
    );
    check("someone whose phone can't show a request isn't found", await everyWay(pat, bo), AS_NOBODY);
  });

  // ── Whoever asked them ────────────────────────────────────────────────────

  await undone(async () => {
    await join(at(oscar, D), "Secretary");
    const { request_id: asked } = await ask(oscar, pat);
    await decline(pat, asked);
    check(
      "an officer who asked them is found, from the chapter they asked from and no other",
      [
        await reach(pat, oscar),
        await reach(pat, at(oscar, D)),
        (await find(pat, "oscar")).map((r) => [r.chapter_name, r.reach]),
        await page(pat, B),
      ],
      ["open", "none", [["Beta", "open"]], []],
    );
    const answer = await start(pat, oscar);
    check(
      "so writing to them accepts it, though it was declined",
      [answer.accepted, answer.created, (await sent(oscar)).length],
      [true, false, 0],
    );
  });
  await undone(async () => {
    const { request_id: asked } = await ask(pat, bo);
    await turn(pat, false);
    check(
      "someone who turned it off after asking: the request still waits and can be accepted",
      [
        await reach(bo, pat),
        (await received(bo)).length,
        await undone(async () => (await accept(bo, asked)).accepted),
      ],
      ["none", 1, true],
    );
    await decline(bo, asked);
    check(
      "and once it is declined they can't be written to",
      await start(bo, pat),
      { refused: "not_found", ask_first: false },
    );
  });

  // ── Off, leaving, and coming back ─────────────────────────────────────────

  await undone(async () => {
    const { request_id: waits } = await ask(boris, pat);
    const { request_id: talks } = await ask(pat, bo);
    const { channel_id: channel } = await accept(bo, talks);
    await turn(pat, false);
    check(
      "off, they find nobody and nobody finds them, and what they have stays",
      [
        await standing(pat),
        await names(pat, "sue"),
        await reach(ann, pat),
        await names(boris, "pat"),
        await reach(pat, boris),
        (await ask(pat, sue)).refused,
        (await say(channel, pat)).length,
        (await say(channel, bo)).length,
        (await accept(pat, waits)).accepted,
      ],
      ["none", [], "none", [], "none", "not_found", 1, 1, true],
    );
  });
  await undone(async () => {
    await leave(bo);
    const gone = await isOn(bo);
    await join(bo, "Member");
    check(
      "leaving turns it off, and someone who comes back starts off",
      [gone, await setting(bo), await reach(ann, bo)],
      [false, offer(), "none"],
    );
  });
  await undone(async () => {
    await q(`select anonymize_user($1)`, [bo.user]);
    check("so does deleting an account", await isOn(bo), false);
  });
  await undone(async () => {
    await give(bo, "Alumni");
    const alum = [await setting(bo), await reach(ann, bo), await names(pat, "bo li"), await told(bo)];
    await give(bo, "Member");
    check(
      "an alum's stays on and does nothing, until they are a member again",
      [alum, await reach(ann, bo)],
      [[offer({ findable: true, schools: [] }), "none", [], "none"], "request"],
    );
  });

  // ── The role on a tag ─────────────────────────────────────────────────────

  const match = async (c, name, ...jobs) => {
    const r = await role(c, name);
    for (const job of jobs) {
      await q(`insert into chapter_council_roles (chapter_id, label, role_ids) values ($1, $2, $3)`, [c, job, [r]]);
    }
  };
  /**
   * Bo's role in each place that draws a tag, and whether his setting says
   * officers find him. `roles` are what he is given once the two have written.
   */
  const tags = async (...roles) => {
    const read = (of) =>
      undone(async () => {
        if (roles.length > 0) await give(bo, ...roles);
        return of();
      });
    // So he can ask her whatever his role is.
    await turn(ann, true);
    const { request_id: asked } = await ask(ann, bo);
    const [inSent] = await read(() => sent(ann));
    const [inReceived] = await undone(async () => {
      await q(`delete from chat_message_requests`);
      await ask(bo, ann);
      return read(() => received(ann));
    });
    const { channel_id: channel } = await accept(bo, asked);
    return read(async () => [
      inSent.title,
      inReceived.title,
      (await card(ann, bo)).title,
      (await rows("shared_dms", ann.c, ann.user))[0].title,
      (await call("shared_conversation_people", channel, ann.user)).people.find((p) => p.user_id === bo.user).title,
      (await setting(bo)).officer,
    ]);
  };
  const on = (title) => [...Array(5).fill(title), title !== null];
  await undone(async () => {
    await match(B, "Member", "treasurer", "risk manager", "philanthropy chair");
    check("a role matched to three jobs is on the tag everywhere", await tags(), on("Member"));
  });
  await undone(async () => {
    await match(B, "Member", "treasurer", "risk manager", "philanthropy chair", "scholarship chair");
    check("one matched to four is on nobody's", await tags(), on(null));
  });
  await undone(async () => {
    await match(B, "Member", "treasurer");
    for (let n = 0; n < 9; n += 1) await person(`Many ${n}`, B, "Member");
    check("nor is one that more than ten people hold", await tags(), on(null));
  });
  for (const [kind, ...roles] of [
    ["an alum", "Alumni", "Secretary"],
    ["a new member", "New Member", "Social chair"],
  ]) {
    await undone(async () => {
      check(`${kind} who does a job is on a tag by their chapter alone`, await tags(...roles), on(null));
    });
  }
  await undone(async () => {
    const { channel_id: channel } = await accept(sue, (await ask(ann, sue)).request_id);
    await q(`update roles set permissions = '{}' where chapter_id = $1`, [B]);
    check(
      "nor is an officer whose roles show them nobody, which ends the conversation",
      (await rows("shared_dms", ann.c, ann.user)).map((r) => [r.channel_id, r.closed, r.title]),
      [[channel, true, null]],
    );
  });
  await undone(async () => {
    check(
      "a member who does two has both, in the chapter's order",
      await tags("Member", "Secretary", "Social chair"),
      on("Secretary, Social chair"),
    );
  });
  await undone(async () => {
    const secretary = await role(B, "Secretary");
    for (const job of ["treasurer", "risk manager", "philanthropy chair", "scholarship chair"]) {
      await q(`insert into chapter_council_roles (chapter_id, label, role_ids) values ($1, $2, $3)`, [D, job, [secretary]]);
    }
    check(
      "what one chapter matches says nothing about another's officers",
      (
        await q(`select user_id from chapter_officers($1, council_jobs()) where role_id = $2`, [[B, D], secretary])
      ).map((r) => r.user_id),
      [sue.user],
    );
  });

  // ── Reach, in one read ────────────────────────────────────────────────────

  await undone(async () => {
    await q(`insert into chapter_release_rings (chapter_id, ring) values ($1, 'beta')`, [B]);
    const bare = async (name, c) => {
      const who = await person(name, c, "Member");
      await q(`delete from user_release_rings where user_id = $1`, [who.user]);
      return who;
    };
    const cases = {
      "on beta": bo,
      "on beta through a chapter": await bare("Ring One", B),
      "on stable in a beta chapter": await person("Ring Two", B, "Member"),
      "in no beta chapter": await bare("Ring Three", D),
      "in no chapter": await bare("Ring Four", D),
      "an alum in a beta chapter": await bare("Ring Six", B),
      "stopped by Frapp": await person("Ring Seven", B, "Member"),
      "stopped until yesterday": await person("Ring Eight", B, "Member"),
      deleted: await bare("Ring Five", B),
    };
    await give(cases["an alum in a beta chapter"], "Alumni");
    await stop(cases["stopped by Frapp"]);
    await stop(cases["stopped until yesterday"]);
    await q(`update chat_shared_stops set until = now() - interval '1 day' where user_id = $1`, [
      cases["stopped until yesterday"].user,
    ]);
    await ring(cases["on stable in a beta chapter"], "stable");
    await leave(cases["in no chapter"]);
    await q(`update users set deleted_at = now() where id = $1`, [cases.deleted.user]);
    const people = Object.values(cases).map((who) => who.user);
    const found = new Set((await q(`select user_id from chat_reachable($1)`, [people])).map((r) => r.user_id));
    check(
      "it agrees with the rules on the release ring and on being stopped, for each kind of person",
      Object.fromEntries(
        await Promise.all(
          Object.entries(cases).map(async ([kind, who]) => [
            kind,
            [
              found.has(who.user),
              kind !== "deleted" &&
                (await call("can_open_shared_chat", who.user)) &&
                !(await call("shared_chat_stopped", who.user)),
            ],
          ]),
        ),
      ),
      {
        "on beta": [true, true],
        "on beta through a chapter": [true, true],
        "on stable in a beta chapter": [false, false],
        "in no beta chapter": [false, false],
        "in no chapter": [false, false],
        "an alum in a beta chapter": [true, true],
        "stopped by Frapp": [false, false],
        "stopped until yesterday": [true, true],
        deleted: [false, false],
      },
    );
  });

  // ── Who may call what ─────────────────────────────────────────────────────

  const CALLED = ["chat_findable_setting", "set_chat_findable"];
  const INSIDE = [
    "chapter_findable",
    "chat_finder_standing",
    "chat_reachable",
    "members_who_may_be_found",
    "officer_job_roles",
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
    "the API calls the setting's two and nothing else here, and no client calls any",
    [
      (
        await one(
          `select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace and proname = any ($1)`,
          [[...CALLED, ...INSIDE]],
        )
      ).n,
      await callable("service_role"),
      await callable("authenticated"),
      await callable("anon"),
    ],
    [CALLED.length + INSIDE.length, CALLED, [], []],
  );
  check(
    "nobody but those functions reads or writes the table, or hears its changes",
    [
      ...(await q(
        `select r.who, p.what
           from (values ('anon'), ('authenticated'), ('service_role')) r (who)
          cross join (values ('select'), ('insert'), ('update'), ('delete')) p (what)
          where has_table_privilege(r.who, 'public.chat_findable_members', p.what)`,
      )),
      ...(await q(
        `select policyname from pg_policies where tablename = 'chat_findable_members'
         union all
         select pubname from pg_publication_tables where tablename = 'chat_findable_members'`,
      )),
      (await one(`select relrowsecurity as r from pg_class where oid = 'public.chat_findable_members'::regclass`)).r,
    ],
    [true],
  );
} catch (e) {
  miss();
  console.log(`ERR   members who choose to be found\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`);
} finally {
  await db.exec("rollback");
}
