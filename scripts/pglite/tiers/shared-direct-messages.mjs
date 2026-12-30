import { readFileSync } from "node:fs";

import { db, miss } from "../harness.mjs";

// ─── Functional: officers at two chapters write to each other ───────────────
// (shared_direct_messages.sql, #9341)
//
// `spec/behavior/chat/between-chapters.md`, on the functions the API, the read
// policies and the triggers call:
//
//   - who can write to whom, the same in both directions, and that nobody else
//     is found, by name, by chapter or by id;
//   - one conversation for each pair, what is refused before it, and the texts
//     that go through before a reply;
//   - each row of "When someone leaves or changes";
//   - that a third person gets nothing, whatever their permissions;
//   - blocks, hiding and reports.
console.log("\n=== Functional: messages between chapters (#9341) ===");

const P = "c9341000-0000-4000-8000-0000000000";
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
/** Runs `fn` and takes back everything it wrote. */
const undone = async (fn) => {
  await db.exec("savepoint undone");
  try {
    return await fn();
  } finally {
    await db.exec("rollback to savepoint undone");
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

  // ── The school ────────────────────────────────────────────────────────────

  const [SCHOOL, OTHER_SCHOOL] = ["51", "52"].map(id);
  await q(
    `insert into schools (id, name, short_name, status)
     values ($1, 'Test Tech', 'TT', 'verified'), ($2, 'Far Tech', 'FT', 'verified')`,
    [SCHOOL, OTHER_SCHOOL],
  );
  const [A, B, D, Z, O, COUNCIL] = ["a1", "a2", "a3", "a4", "a5", "c0"].map(id);
  await q(
    `insert into chapters (id, name, university, branding)
     values ($1, 'Alpha', 'TT', '{}'), ($2, 'Beta', 'TT', '{}'),
            ($3, 'Delta', 'TT', '{"greek_letters": "ΔΔ", "short_name": "DD"}'),
            ($4, 'Zeta', 'TT', '{}'), ($5, 'Omega', 'FT', '{}')`,
    [A, B, D, Z, O],
  );
  await q(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype, council_verified_at)
     values ($1, 'IFC', 'TT', 'council', 'ifc', 'open_bidding', $2, 'council', now())`,
    [COUNCIL, SCHOOL],
  );
  for (const chapter of [A, B, D, Z]) {
    await q(
      `insert into school_chapters (school_id, chapter_id, status) values ($1, $2, 'active')`,
      [SCHOOL, chapter],
    );
  }
  await q(
    `insert into school_chapters (school_id, chapter_id, status) values ($1, $2, 'active')`,
    [OTHER_SCHOOL, O],
  );
  await q(
    `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
     values ($1, $2, 'accepted', 'council'), ($1, $3, 'accepted', 'council')`,
    [COUNCIL, A, B],
  );
  const CHAPTER = { A, B, D, Z, O, C: COUNCIL };
  const letterOf = Object.fromEntries(
    Object.entries(CHAPTER).map(([letter, chapter]) => [chapter, letter]),
  );

  const NAMES = [
    "presA",
    "socA",
    "memA",
    "newA", // Alpha's president, and a new member.
    "presB",
    "execB",
    "socB",
    "alumB", // Beta's president, and an alum.
    "stableB", // Beta's president, on the stable ring.
    "presD",
    "presZ",
    "presO",
    "officer", // Runs the council.
    "cpres", // The council's president, without `council:chapters_manage`.
    "both", // Alpha's president and Beta's. Joins below.
  ];
  const U = Object.fromEntries(NAMES.map((name, i) => [name, id(`e${i.toString(16)}`)]));
  const nameOf = Object.fromEntries(NAMES.map((name) => [U[name], name]));
  for (const name of NAMES) {
    await q(
      `insert into users (id, supabase_auth_id, email, display_name, bio, graduation_year)
       values ($1, $1, $2, $3, 'bio of ' || $3, 2027)`,
      [U[name], `${name}@dm.test`, name],
    );
    if (name !== "stableB") {
      await q(
        `insert into user_release_rings (user_id, ring) values ($1, 'beta')`,
        [U[name]],
      );
    }
  }

  const roles = {};
  const role = async (key, chapter, name, permissions, system = null, place = 1) => {
    roles[key] = (
      await one(
        `insert into roles (chapter_id, name, system_key, permissions, display_order)
         values ($1, $2, $3, $4, $5)
         on conflict (chapter_id, name)
         do update set permissions = excluded.permissions, display_order = excluded.display_order
         returning id`,
        [CHAPTER[chapter], name, system, permissions, place],
      )
    ).id;
  };
  const VIEW = ["members:view"];
  for (const c of ["A", "B", "D", "Z", "O"]) {
    await role(`pres${c}`, c, `Archon ${c}`, ["*"], "PRESIDENT");
    await role(`mem${c}`, c, `Plain ${c}`, VIEW);
  }
  await role("socA", "A", "Social chair", VIEW);
  await role("socB", "B", "Social chair", VIEW);
  await role("execB", "B", "Exec board", VIEW, null, 2);
  await role("newA", "A", "New", VIEW, "NEW_MEMBER");
  await role("alumB", "B", "Grad", VIEW, "ALUMNI");
  await role("manage", "C", "VP", ["members:view", "council:chapters_manage"]);
  await role("cpres", "C", "Head", VIEW, "PRESIDENT");
  const join = async (name, c, keys, at = "2026-01-01") => {
    await q(
      `insert into members (user_id, chapter_id, role_ids, created_at) values ($1, $2, $3, $4)`,
      [U[name], CHAPTER[c], keys.map((k) => roles[k]), at],
    );
    await give(name, c, keys);
  };
  // Joining may add a chapter's Everyone role, so the roles are set again.
  const give = (name, c, keys) =>
    q(
      `update members set role_ids = $3 where user_id = $1 and chapter_id = $2`,
      [U[name], CHAPTER[c], keys.map((k) => roles[k])],
    );
  const leave = (name, c) =>
    q(`delete from members where user_id = $1 and chapter_id = $2`, [
      U[name],
      CHAPTER[c],
    ]);
  await join("presA", "A", ["presA"]);
  await join("socA", "A", ["socA"]);
  await join("memA", "A", ["memA"]);
  await join("newA", "A", ["presA", "newA"]);
  await join("presB", "B", ["presB"]);
  await join("execB", "B", ["execB"]);
  await join("socB", "B", ["socB"]);
  await join("alumB", "B", ["presB", "alumB"]);
  await join("stableB", "B", ["presB"]);
  await join("presD", "D", ["presD"]);
  await join("presZ", "Z", ["presZ"]);
  await join("presO", "O", ["presO"]);
  await join("officer", "C", ["manage"]);
  await join("cpres", "C", ["cpres"]);

  // ── A chapter checked by hand ─────────────────────────────────────────────

  const checkedAt = async (c) =>
    (
      await one(`select chapter_checked_schools($1) as s`, [CHAPTER[c]])
    ).s.map((s) => (s === SCHOOL ? "TT" : "FT"));
  const byHand = (school, c, name, letters, short) =>
    attempt(`select * from check_school_chapter($1, $2, $3, $4, $5)`, [
      school,
      CHAPTER[c],
      name,
      letters,
      short,
    ]);
  check(
    "a council's chapters and the council are checked, the rest are not",
    [
      await checkedAt("A"),
      await checkedAt("C"),
      await checkedAt("D"),
      await checkedAt("O"),
    ],
    [["TT"], ["TT"], [], []],
  );
  check(
    "a check by hand needs the name, letters and short name as they are, and that school",
    [
      await byHand(SCHOOL, "D", "Delta Old", "ΔΔ", "DD"),
      await byHand(SCHOOL, "D", "Delta", "ΔΣ", "DD"),
      await byHand(SCHOOL, "D", "Delta", "ΔΔ", null),
      await byHand(OTHER_SCHOOL, "D", "Delta", "ΔΔ", "DD"),
      await byHand(SCHOOL, "C", "IFC", null, null),
      await checkedAt("D"),
    ],
    ["P0002", "P0002", "P0002", "P0002", "P0002", []],
  );
  check(
    "it answers what it checked",
    await q(`select * from check_school_chapter($1, $2, 'Delta', 'ΔΔ', 'DD')`, [
      SCHOOL,
      D,
    ]),
    [
      {
        school: "Test Tech",
        name: "Delta",
        greek_letters: "ΔΔ",
        short_name: "DD",
      },
    ],
  );
  check(
    "with no letters and no short name it takes null",
    [await byHand(OTHER_SCHOOL, "O", "Omega", null, null), await checkedAt("O")],
    ["ok", ["FT"]],
  );
  await undone(async () => {
    const seen = [];
    const set = async (sql, params) => {
      await q(sql, params);
      seen.push((await checkedAt("D")).length);
    };
    const brand = (json) =>
      set(`update chapters set branding = $2 where id = $1`, [D, json]);
    await set(`update chapters set name = 'Alpha' where id = $1`, [D]);
    await set(`update chapters set name = 'Delta' where id = $1`, [D]);
    await brand({ greek_letters: "ΑΑ", short_name: "DD" });
    await brand({ greek_letters: "ΔΔ", short_name: "AA" });
    await brand({ greek_letters: "ΔΔ", short_name: "DD", accent: "#112233" });
    await set(
      `insert into school_chapters (school_id, chapter_id, status, is_primary) values ($1, $2, 'active', false)`,
      [OTHER_SCHOOL, D],
    );
    check(
      "a new name, letters or short name undoes it, putting them back restores it, and a second school isn't covered",
      seen,
      [0, 1, 0, 0, 1, 1],
    );
    await q(`update schools set status = 'suspended' where id = $1`, [SCHOOL]);
    check(
      "nobody is checked at a suspended school, council or not",
      [await checkedAt("D"), await checkedAt("A"), await checkedAt("C")],
      [[], [], []],
    );
  });

  // ── Who can write to whom ─────────────────────────────────────────────────

  const HOME = {
    ...Object.fromEntries(
      NAMES.map((name) => [name, name.at(-1)]),
    ),
    officer: "C",
    cpres: "C",
  };
  const PEOPLE = NAMES.filter((name) => name !== "both");
  const reached = async (viewer, c = HOME[viewer]) =>
    Object.fromEntries(
      (
        await q(`select * from chat_reach_people($1, $2)`, [
          U[viewer],
          CHAPTER[c],
        ])
      )
        .map((r) => [`${nameOf[r.user_id]}@${letterOf[r.chapter_id]}`, r.reach])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  const matrix = {};
  for (const name of PEOPLE) matrix[name] = await reached(name);
  check("who reaches whom", matrix, {
    presA: {
      "execB@B": "open",
      "officer@C": "open",
      "presB@B": "open",
      "presD@D": "open",
      "socB@B": "request",
    },
    socA: {
      "execB@B": "request",
      "officer@C": "open",
      "presB@B": "request",
      "presD@D": "request",
      "socB@B": "open",
    },
    memA: {},
    newA: {},
    presB: {
      "officer@C": "open",
      "presA@A": "open",
      "presD@D": "open",
      "socA@A": "request",
    },
    execB: {
      "officer@C": "open",
      "presA@A": "open",
      "presD@D": "open",
      "socA@A": "request",
    },
    socB: {
      "officer@C": "open",
      "presA@A": "request",
      "presD@D": "request",
      "socA@A": "open",
    },
    alumB: {},
    stableB: {},
    presD: {
      "execB@B": "open",
      "officer@C": "request",
      "presA@A": "open",
      "presB@B": "open",
      "socA@A": "request",
      "socB@B": "request",
    },
    presZ: {},
    presO: {},
    officer: {
      "execB@B": "open",
      "presA@A": "open",
      "presB@B": "open",
      "presD@D": "request",
      "socA@A": "open",
      "socB@B": "open",
    },
    cpres: {},
  });
  /** Pairs where one side reaches the other and gets something else back. */
  const oneWay = async (people) => {
    const all = {};
    for (const [name, c] of people) all[`${name}@${c}`] = await reached(name, c);
    return Object.entries(all).flatMap(([from, to]) =>
      Object.entries(to)
        .filter(([who, reach]) => all[who]?.[from] !== reach)
        .map(([who]) => `${from}>${who}`),
    );
  };
  check(
    "and it is the same both ways",
    await oneWay(PEOPLE.map((name) => [name, HOME[name]])),
    [],
  );
  const reach = async (from, fc, to, tc) =>
    (
      await one(`select chat_reach($1, $2, $3, $4) as r`, [
        U[from] ?? null,
        CHAPTER[fc] ?? null,
        U[to] ?? null,
        CHAPTER[tc] ?? null,
      ])
    ).r;
  check(
    "one pair: the reach of that pair, and none for a wrong chapter, no person or yourself",
    [
      await reach("presA", "A", "presB", "B"),
      await reach("presA", "A", "socB", "B"),
      await reach("presA", "A", "presB", "D"),
      await reach("presA", "B", "presD", "D"),
      await reach("presA", "A", "presA", "A"),
      await reach("presA", "A", null, "B"),
      await reach("presA", "A", "presB", null),
      await reach(null, "A", "presB", "B"),
    ],
    ["open", "request", "none", "none", "none", "none", "none", "none"],
  );
  await undone(async () => {
    await q(
      `insert into school_chapters (school_id, chapter_id, status, is_primary) values ($1, $2, 'active', false)`,
      [OTHER_SCHOOL, A],
    );
    check(
      "a council vouches for a chapter at the council's own school only",
      [
        await checkedAt("A"),
        await reach("presA", "A", "presO", "O"),
        await reach("presO", "O", "presA", "A"),
      ],
      [["TT"], "none", "none"],
    );
  });
  await undone(async () => {
    await q(`update school_chapters set status = 'ended' where chapter_id = $1`, [D]);
    check(
      "a chapter checked by hand can't be found once it has left the school",
      [
        await reach("presA", "A", "presD", "D"),
        await reach("presD", "D", "presA", "A"),
      ],
      ["none", "none"],
    );
  });
  await undone(async () => {
    await q(`update chapters set council_verified_at = null where id = $1`, [COUNCIL]);
    check(
      "a council Frapp hasn't approved checks nobody, itself included",
      [await checkedAt("A"), await checkedAt("C"), await checkedAt("D")],
      [[], [], ["TT"]],
    );
  });
  for (const [kind, system] of [
    ["an alum", "ALUMNI"],
    ["a new member", "NEW_MEMBER"],
  ]) {
    await undone(async () => {
      await role("outC", "C", "Left out", VIEW, system);
      await give("officer", "C", ["manage", "outC"]);
      check(
        `a council officer who is ${kind} there can't write or be found`,
        [
          await reached("officer"),
          await reach("presA", "A", "officer", "C"),
          (await one(`select shared_finder_state($1, $2) as s`, [COUNCIL, U.officer])).s,
        ],
        [{}, "none", "none"],
      );
    });
  }
  await undone(async () => {
    const both = async () => [
      await reach("presA", "A", "officer", "C"),
      await reach("officer", "C", "presA", "A"),
    ];
    await byHand(SCHOOL, "A", "Alpha", null, null);
    const linked = await both();
    await q(
      `update council_chapters set status = 'suspended' where council_id = $1 and chapter_id = $2`,
      [COUNCIL, A],
    );
    check(
      "a chapter whose council link is suspended asks first, and so does the council",
      [linked, await both()],
      [["open", "open"], ["request", "request"]],
    );
  });
  await undone(async () => {
    await join("officer", "A", ["memA"]);
    await join("both", "A", ["presA"]);
    await join("both", "B", ["presB"]);
    check(
      "someone who is in both chapters is reached from each, and reaches back",
      [
        await reach("officer", "C", "presA", "A"),
        await reach("presA", "A", "officer", "C"),
        await reach("both", "B", "presA", "A"),
        await reach("presA", "A", "both", "B"),
        await reach("both", "A", "presB", "B"),
        await reach("presB", "B", "both", "A"),
        await reach("both", "A", "both", "B"),
      ],
      ["open", "open", "open", "open", "open", "open", "none"],
    );
    check(
      "both ways for everyone, in every chapter they are in",
      await oneWay([
        ...PEOPLE.map((name) => [name, HOME[name]]),
        ["officer", "A"],
        ["both", "A"],
        ["both", "B"],
      ]),
      [],
    );
  });
  await undone(async () => {
    const found = [];
    const phones = async (sql, params) => {
      await q(sql, params);
      found.push(await reach("presA", "A", "presB", "B"));
    };
    await phones(
      `insert into push_tokens (user_id, token, opens_shared_chats) values ($1, 'dm-old', true)`,
      [U.presB],
    );
    // Theirs says nothing about who they can write to.
    found.push(await reach("presB", "B", "presA", "A"));
    await phones(
      `insert into push_tokens (user_id, token, opens_shared_direct) values ($1, 'dm-new', true)`,
      [U.presB],
    );
    check(
      "someone whose phones all lack the screen isn't found until one has it",
      found,
      ["none", "open", "open"],
    );
  });
  await undone(async () => {
    const seen = [];
    const match = (job, picked, none) =>
      q(`select match_chapter_council_role($1, $2, $3, $4, $5)`, [
        B,
        job,
        picked,
        none,
        U.presB,
      ]);
    for (const job of ["President", "Treasurer", "Secretary", "Risk manager"]) {
      await match(job, [roles.presB], false);
    }
    seen.push(await reach("presA", "A", "presB", "B"));
    seen.push(await reach("presB", "B", "presA", "A"));
    await match("Secretary", [], true);
    seen.push(await reach("presA", "A", "presB", "B"));
    check("a role matched to 4 jobs makes nobody an officer, 3 is fine", seen, [
      "none",
      "none",
      "open",
    ]);
  });
  await undone(async () => {
    const more = (from, to) =>
      q(
        `with made as (
           insert into users (supabase_auth_id, email, display_name)
           select gen_random_uuid(), 'dmmore' || n || '@dm.test', 'more' from generate_series(${from}, ${to}) n
           returning id
         )
         insert into members (user_id, chapter_id, role_ids) select id, $1, array[$2::text] from made`,
        [B, roles.presB],
      );
    // presB, alumB and stableB hold it already.
    await more(1, 7);
    const ten = await reach("presA", "A", "presB", "B");
    await more(8, 8);
    check(
      "a role 10 people hold still makes officers, one 11 hold makes none",
      [ten, await reach("presA", "A", "presB", "B")],
      ["open", "none"],
    );
  });

  const state = async (name, c = HOME[name]) =>
    (
      await one(`select shared_finder_state($1, $2) as s`, [
        CHAPTER[c],
        U[name] ?? null,
      ])
    ).s;
  const states = {};
  for (const name of PEOPLE) states[name] = await state(name);
  check("what New message offers each person", states, {
    presA: "open",
    socA: "open",
    memA: "none",
    newA: "none",
    presB: "open",
    execB: "open",
    socB: "open",
    alumB: "none",
    stableB: "none",
    presD: "open",
    presZ: "unchecked",
    presO: "open", // Checked, with nobody else at the school.
    officer: "open",
    cpres: "none",
  });
  check(
    "nothing in a chapter they aren't in, for nobody, or without a school",
    [
      await state("presA", "B"),
      await state("nobody", "A"),
      await undone(async () => {
        await q(`update school_chapters set status = 'ended' where chapter_id = $1`, [Z]);
        return state("presZ");
      }),
      await undone(async () => {
        await q(`insert into chat_shared_stops (user_id) values ($1)`, [U.presZ]);
        return state("presZ");
      }),
    ],
    ["none", "none", "none", "none"],
  );

  // ── Finding ───────────────────────────────────────────────────────────────

  const found = async (viewer, query, chapter = null, limit = 20) =>
    (
      await q(`select * from find_people_between_chapters($1, $2, $3, $4, $5)`, [
        U[viewer],
        CHAPTER[HOME[viewer]],
        query,
        chapter && CHAPTER[chapter],
        limit,
      ])
    ).map((r) => `${r.name}@${letterOf[r.chapter_id]}`);
  check(
    "typing finds by name, by the chapter's word for the role and by the job",
    [
      await found("presA", "presb"),
      await found("presA", "archon"),
      await found("presA", "president"),
      await found("presA", "vp"),
      await found("socA", "soc"),
      await found("socA", "archon"),
    ],
    [
      ["presB@B"],
      ["presB@B", "presD@D"],
      ["presB@B", "presD@D"],
      ["officer@C"],
      ["socB@B"],
      ["presB@B", "presD@D"],
    ],
  );
  check(
    "less than two letters, a wildcard or nothing finds nobody",
    [
      await found("presA", "p"),
      await found("presA", "p r"),
      await found("presA", "%%"),
      await found("presA", "p_"),
      await found("presA", "  "),
      await found("presA", null),
    ],
    [[], [], [], [], [], []],
  );
  check(
    "a chapter's page has everyone they can write to or ask, in the order of its roles",
    [
      await found("presA", null, "B"),
      await found("socA", null, "B"),
      await found("officer", null, "D"),
      await found("presA", null, "Z"),
      await found("presA", null, "O"),
      await found("presA", null, "A"),
      await found("memA", null, "B"),
      await found("presA", null, "B", 1),
      await found("presA", "president", "D"),
    ],
    [
      ["presB@B", "socB@B", "execB@B"],
      ["presB@B", "socB@B", "execB@B"],
      ["presD@D"],
      [],
      [],
      [],
      [],
      ["presB@B"],
      ["presD@D"],
    ],
  );
  check(
    "a found person is what crosses and no more",
    Object.keys(
      (
        await q(`select * from find_people_between_chapters($1, $2, 'presb')`, [
          U.presA,
          A,
        ])
      )[0],
    ),
    [
      "user_id",
      "name",
      "avatar_url",
      "title",
      "jobs",
      "chapter_id",
      "chapter_name",
      "chapter_kind",
      "branding",
      "reach",
      "can_group",
    ],
  );
  const chapters = async (viewer, only = null) =>
    (
      await q(`select * from find_chapters_between($1, $2, $3)`, [
        U[viewer],
        CHAPTER[HOME[viewer]],
        only && CHAPTER[only],
      ])
    ).map((r) => [r.name, r.kind, r.school_name]);
  check(
    "the chapters: only ones with someone to write to or ask, with the school both are at",
    [
      await chapters("presA"),
      await chapters("socA"),
      await chapters("officer"),
      await chapters("presA", "D"),
      await chapters("socA", "D"),
      await chapters("memA"),
      await chapters("presZ"),
      await chapters("presO"),
    ],
    [
      [
        ["Beta", "chapter", "Test Tech"],
        ["Delta", "chapter", "Test Tech"],
        ["IFC", "council", "Test Tech"],
      ],
      [
        ["Beta", "chapter", "Test Tech"],
        ["Delta", "chapter", "Test Tech"],
        ["IFC", "council", "Test Tech"],
      ],
      [
        ["Alpha", "chapter", "Test Tech"],
        ["Beta", "chapter", "Test Tech"],
        ["Delta", "chapter", "Test Tech"],
      ],
      [["Delta", "chapter", "Test Tech"]],
      [["Delta", "chapter", "Test Tech"]],
      [],
      [],
      [],
    ],
  );

  const card = async (viewer, person, c, vc = HOME[viewer]) =>
    q(`select * from person_between_chapters($1, $2, $3, $4)`, [
      U[viewer] ?? null,
      CHAPTER[vc],
      U[person] ?? person,
      CHAPTER[c] ?? c,
    ]);
  check("a card", await card("presA", "presB", "B"), [
    {
      user_id: U.presB,
      name: "presB",
      avatar_url: null,
      class_year: 2027,
      bio: "bio of presB",
      title: "Archon B",
      chapter_id: B,
      chapter_name: "Beta",
      chapter_kind: "chapter",
      branding: {},
      channel_id: null,
      blocked: false,
      reach: "open",
      can_group: true,
    },
  ]);
  check(
    "and one for someone they would have to ask, which says so",
    (await card("presA", "socB", "B")).map((r) => [r.name, r.reach]),
    [["socB", "request"]],
  );
  check(
    "no card for someone who can't be found, in another chapter than named, or who isn't there",
    [
      await card("presA", "presB", "D"),
      await card("presA", "memA", "A"),
      await card("presA", "alumB", "B"),
      await card("presA", "stableB", "B"),
      await card("presA", "presO", "O"),
      await card("presA", id("99"), "B"),
      await card("presA", "presB", id("99")),
      await card("presA", null, "B"),
      await card("memA", "presB", "B"),
      await card("presA", "presD", "D", "B"),
      await card(null, "presB", "B", "A"),
    ],
    [[], [], [], [], [], [], [], [], [], [], []],
  );

  // ── Starting ──────────────────────────────────────────────────────────────

  const startRow = async (from, fc, to, tc, limit = 20, hours = 24) =>
    (
      await one(`select start_shared_dm($1, $2, $3, $4, $5, $6) as r`, [
        U[from] ?? null,
        CHAPTER[fc],
        U[to] ?? to,
        CHAPTER[tc] ?? tc,
        limit,
        hours,
      ])
    ).r;
  /** The refusal, or whether it was made. */
  const start = async (...args) => {
    const r = await startRow(...args);
    return r.refused ?? r.created;
  };
  const refusedAll = async () => [
    await start("presA", "A", "socB", "B"),
    await start("presA", "A", "memA", "A"),
    await start("presA", "A", "presA", "A"),
    await start("presA", "A", "stableB", "B"),
    await start("presA", "A", "presZ", "Z"),
    await start("presA", "A", "presO", "O"),
    await start("presA", "A", id("99"), "B"),
    await start("presA", "A", "presB", id("99")),
    await start("presA", "A", null, "B"),
    await start("presA", "B", "presD", "D"),
  ];
  const NOT_FOUND = Array(10).fill("not_found");
  check(
    "out of reach, hidden, gone or never there: one answer",
    await refusedAll(),
    NOT_FOUND,
  );
  check(
    "the sender's own state: no job, an alum, a new member, stable, not checked",
    [
      await start("memA", "A", "presB", "B"),
      await start("alumB", "B", "presA", "A"),
      await start("newA", "A", "presB", "B"),
      await start("stableB", "B", "presA", "A"),
      await start("presZ", "Z", "presA", "A"),
      await start("presZ", "Z", id("99"), "A"),
    ],
    [
      "not_found",
      "not_found",
      "not_found",
      "not_found",
      "unchecked",
      "unchecked",
    ],
  );
  await undone(async () => {
    await q(`update members set created_at = now() - interval '23 hours' where user_id = $1`, [U.presA]);
    await q(`insert into chat_shared_stops (user_id, until) values ($1, now() + interval '1 day')`, [U.presB]);
    check(
      "too new and stopped are said the same whoever it is to",
      [
        await start("presA", "A", "presD", "D"),
        await start("presA", "A", id("99"), "D"),
        await start("presB", "B", "presD", "D"),
        await start("presB", "B", id("99"), "D"),
        await start("presD", "D", "presB", "B"), // To someone stopped.
      ],
      ["too_new", "too_new", "stopped", "stopped", "not_found"],
    );
    await q(`update chat_shared_stops set until = now() - interval '1 minute'`);
    check("a stop that ended", await start("presB", "B", "presD", "D"), true);
  });
  await undone(async () => {
    await join("both", "A", ["presA"]);
    await join("both", "B", ["presB"]);
    check(
      "the day's conversations count from every chapter, and opening one again is never refused",
      [
        await start("both", "A", "presB", "B", 2),
        await start("both", "B", "presD", "D", 2),
        await start("both", "A", "socB", "B", 2),
        await start("both", "A", id("99"), "D", 2),
        await start("both", "A", "presB", "B", 2),
        await start("presD", "D", "both", "A", 2),
      ],
      [true, true, "daily_limit", "daily_limit", false, true],
    );
    await q(`update chat_channels set created_at = now() - interval '25 hours' where type = 'SHARED_DM'`);
    check(
      "and only for a day",
      [
        await start("both", "A", "presD", "D", 2), // presD started that one.
        await start("both", "B", "presA", "A", 2),
      ],
      [false, true],
    );
  });

  const { channel_id: DM, created } = await startRow("presA", "A", "presB", "B");
  const list = async (name, c = HOME[name]) =>
    (
      await q(`select * from shared_dms($1, $2)`, [CHAPTER[c], U[name]])
    );
  const listed = async (name, c = HOME[name]) =>
    (await list(name, c)).map((r) => [r.name, r.chapter_name, r.title]);
  check(
    "an empty one shows only to who opened it",
    [created, await listed("presA"), await listed("presB")],
    [true, [["presB", "Beta", "Archon B"]], []],
  );
  check(
    "and only their card says it is there",
    [
      (await card("presA", "presB", "B"))[0].channel_id === DM,
      (await card("presB", "presA", "A"))[0].channel_id,
    ],
    [true, null],
  );
  check(
    "a card names only the chapter that person speaks for in it",
    [
      await card("presA", "presB", "D"),
      await card("presA", "presB", "C"),
      await card("presA", "presB", "B", "D"),
    ],
    [[], [], []],
  );
  await undone(async () => {
    const again = await startRow("presB", "B", "presA", "A");
    check(
      "started from the other end it is the same one, and then theirs too",
      [again, await listed("presB")],
      [
        { created: false, accepted: false, channel_id: DM },
        [["presA", "Alpha", "Archon A"]],
      ],
    );
  });
  check(
    "it belongs to neither chapter",
    await q(
      `select c.type, c.chapter_id, c.member_ids, s.user_id, s.chapter_id as speaks_for
         from chat_channels c join chat_channel_seats s on s.channel_id = c.id
        where c.id = $1 order by s.user_id`,
      [DM],
    ).then((rows) =>
      rows.map((r) => [
        r.type,
        r.chapter_id,
        r.member_ids,
        `${nameOf[r.user_id]}@${letterOf[r.speaks_for]}`,
      ]),
    ),
    [
      ["SHARED_DM", null, null, "presA@A"],
      ["SHARED_DM", null, null, "presB@B"],
    ],
  );
  check(
    "a second one for the pair, one with an owner or members, or any other channel without one can't be stored",
    [
      await attempt(
        `insert into chat_channels (name, type, seat_pair) select 'x', 'SHARED_DM', seat_pair from chat_channels where id = $1`,
        [DM],
      ),
      await attempt(`insert into chat_channels (name, type) values ('x', 'SHARED_DM')`),
      await attempt(
        `insert into chat_channels (name, type, seat_pair, chapter_id) values ('x', 'SHARED_DM', 'y', $1)`,
        [A],
      ),
      await attempt(`update chat_channels set member_ids = '{}' where id = $1`, [DM]),
      await attempt(`insert into chat_channels (name, type) values ('x', 'PUBLIC')`),
    ],
    ["23505", "23514", "23514", "23514", "23514"],
  );

  // ── The first texts ───────────────────────────────────────────────────────

  let sent = 0;
  const send = async (by, over = {}, channel = DM) => {
    sent += 1;
    const m = {
      from: HOME[by],
      kind: "text",
      metadata: {},
      client: null,
      root: null,
      content: `words ${sent}`,
      ...over,
    };
    return attempt(
      `insert into chat_messages (id, channel_id, sender_id, content, kind, metadata, client_message_id,
                                  thread_root_id, from_chapter_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + make_interval(secs => $10))`,
      [
        `${P.slice(0, -2)}${(0xf0000 + sent).toString(16).slice(1)}`,
        channel,
        U[by],
        m.content,
        m.kind,
        m.metadata,
        m.client,
        m.root,
        CHAPTER[m.from],
        sent,
      ],
    );
  };
  const lastId = () => `${P.slice(0, -2)}${(0xf0000 + sent).toString(16).slice(1)}`;
  const textsLeft = async (name) =>
    (
      await one(`select texts_left from chat_shared_seats($1, $2, $3)`, [
        U[name],
        CHAPTER[HOME[name]],
        [DM],
      ])
    )?.texts_left;
  const constant = Number(
    /SHARED_FIRST_TEXTS = (\d+)/.exec(
      readFileSync(
        new URL(
          "../../../packages/validation/src/between-chapters.ts",
          import.meta.url,
        ),
        "utf8",
      ),
    )?.[1],
  );
  check(
    "shared_first_texts() is SHARED_FIRST_TEXTS",
    (await one(`select shared_first_texts() as n`)).n,
    constant,
  );
  check(
    "before a reply only text goes through, from their own seat",
    [
      await send("presA", { metadata: { gif: { url: "x" } } }),
      await send("presA", { metadata: { attachment_count: 1 } }),
      await send("presA", { kind: "poll" }),
      await send("presA", { from: "B" }),
      await send("presA", { from: "none" }),
      await send("presD"),
      await textsLeft("presA"),
      await textsLeft("presB"),
    ],
    ["FR001", "FR001", "FR001", "FR404", "FR404", "FR404", 3, 3],
  );
  await undone(async () => {
    check(
      "it holds whoever writes first, not who opened it",
      [
        await send("presB"),
        await send("presB"),
        await send("presB"),
        await send("presB"),
        await send("presA", { kind: "poll" }),
        await textsLeft("presA"),
      ],
      ["ok", "ok", "ok", "FR002", "ok", null],
    );
  });
  await db.exec("delete from realtime.sent");
  const firstSent = await send("presA", { client: "one" });
  check(
    "a message signals exactly its two people",
    [
      firstSent,
      (await q(`select topic from realtime.sent where event = 'message'`))
        .map((r) => nameOf[r.topic.slice("inbox:".length)])
        .sort(),
    ],
    ["ok", ["presA", "presB"]],
  );
  const FIRST = lastId();
  check(
    "then it shows to the other person",
    (await list("presB")).map((r) => [
      r.name,
      Number(r.unread_count),
      r.latest.content,
      r.latest.read_status,
      r.texts_left,
      r.closed,
    ]),
    [["presA", 1, (await list("presA"))[0].latest.content, null, null, false]],
  );
  check(
    "three go through, deleted ones and replies in a thread counted",
    [
      await send("presA", { root: FIRST }),
      await attempt(`update chat_messages set is_deleted = true where id = $1`, [lastId()]),
      await textsLeft("presA"),
      await send("presA", { client: "three" }),
      await textsLeft("presA"),
      await send("presA"),
    ],
    ["ok", "ok", 1, "ok", 0, "FR002"],
  );
  check(
    "sending the third again reaches the index that answers with the first one",
    await send("presA", { client: "three" }),
    "23505",
  );
  check(
    "a reply lifts it for both",
    [
      await send("presB"),
      await textsLeft("presA"),
      await textsLeft("presB"),
      await send("presA"),
      await send("presA", { metadata: { attachment_count: 1 } }),
    ],
    ["ok", null, null, "ok", "ok"],
  );
  check(
    "imported history isn't held",
    await send("presB", { kind: "imported" }),
    "ok",
  );

  // ── What each person reads ────────────────────────────────────────────────

  const as = (userId) => q(`select set_config('t.uid', $1, true)`, [userId]);
  /** Everything a person could try, under one chapter. All empty is "nothing". */
  const gets = async (name, c, channel = DM) => {
    const user = U[name] ?? null;
    await as(user ?? "");
    return {
      words: (
        await one(
          `select count(*)::int as n from chat_messages where channel_id = $1 and can_read_chat_message(id)`,
          [channel],
        )
      ).n > 0,
      topic: (await one(`select can_read_chat_channel($1) as r`, [channel])).r,
      presence: (await one(`select can_see_chat_presence($1) as r`, [channel])).r,
      list: (
        await q(`select 1 from shared_dms($1, $2) where channel_id = $3`, [
          CHAPTER[c],
          user,
          channel,
        ])
      ).length,
      seat: (
        await q(`select 1 from chat_shared_seats($1, $2, $3)`, [
          user,
          CHAPTER[c],
          [channel],
        ])
      ).length,
      search: (
        await q(
          `select 1 from chat_shared_seats($1, $2) s where s.channel ->> 'id' = $3::text`,
          [user, CHAPTER[c], channel],
        )
      ).length,
      people:
        (
          await one(`select shared_conversation_people($1, $2) as p`, [
            channel,
            user,
          ])
        ).p !== null,
      audience: (
        await q(`select 1 from chat_channel_people($1) p where p.user_id = $2`, [
          channel,
          user,
        ])
      ).length,
      report: (
        await one(
          `select report_shared_person($1, $2, $3, $4, 'spam', null) as r`,
          [user, CHAPTER[c], channel, U.presB],
        )
      ).r !== null,
      hides: (
        await q(`select * from hide_direct_message($1, $2, $3)`, [
          channel,
          CHAPTER[c],
          user,
        ])
      ).length,
    };
  };
  const NOTHING = {
    words: false,
    topic: false,
    presence: false,
    list: 0,
    seat: 0,
    search: 0,
    people: false,
    audience: 0,
    report: false,
    hides: 0,
  };
  const ALL = {
    words: true,
    topic: true,
    presence: false, // Nobody is told who has it open.
    list: 1,
    seat: 1,
    search: 1,
    people: true,
    audience: 1,
    report: true,
    hides: 1,
  };
  check(
    "a person in it gets it, under the chapter they speak for",
    await undone(() => gets("presA", "A")),
    ALL,
  );
  await join("both", "A", ["presA"]);
  for (const [who, name, c] of [
    ["another president of the same chapter, with *", "both", "A"],
    ["an officer of the other chapter", "execB", "B"],
    ["a council officer who isn't in it", "officer", "C"],
    ["a third chapter's president", "presD", "D"],
    ["a plain member", "memA", "A"],
    ["someone on the stable ring", "stableB", "B"],
    ["nobody", null, "A"],
  ]) {
    check(`${who} gets nothing`, await undone(() => gets(name, c)), NOTHING);
  }
  await undone(async () => {
    await join("presA", "D", ["presD"]);
    const { list: l, seat, search, report, hides } = await gets("presA", "D");
    check(
      "nor does someone in it, under another chapter they are in",
      [l, seat, search, report, hides],
      [0, 0, 0, false, 0],
    );
  });
  check(
    "the audience and the read rule agree, for every channel and person",
    await q(
      `select c.type, u.display_name
         from chat_channels c cross join users u
        where c.type = 'SHARED_DM'
          and (chat_channel_readable_by(c.id, u.id)
                 is distinct from exists (select 1 from chat_channel_people(c.id) p where p.user_id = u.id)
            or chat_channel_readable_by(c.id, u.id)
                 is distinct from exists (select 1 from chat_channel_people(c.id, u.id)))`,
    ),
    [],
  );
  check(
    "no link, no preview and no place in either chapter's own lists",
    [
      (await q(`select 1 from chat_message_links where channel_id = $1`, [DM])).length,
      (await q(`select 1 from chat_link_previews where channel_id = $1`, [DM])).length,
      (await q(`select 1 from get_channel_unread_counts($1, $2) where channel_id = $3`, [A, U.presA, DM])).length,
      (await q(`select 1 from get_channel_latest_messages($1, $2) where channel_id = $3`, [A, U.presA, DM])).length,
      (await one(`select read_channel_open($1, $2, $3, 50) -> 'channel' as c`, [U.presA, A, DM])).c,
    ],
    [0, 0, 0, 0, null],
  );
  await undone(async () => {
    await q(
      `insert into user_release_rings (user_id, ring) values ($1, 'stable')
       on conflict (user_id) do update set ring = excluded.ring`,
      [U.presB],
    );
    check(
      "someone who goes back to the stable ring isn't found, and keeps what they have",
      [
        await reach("execB", "B", "presA", "A"),
        await reach("presA", "A", "presB", "B"),
        await reach("presB", "B", "presA", "A"),
        (await gets("presB", "B")).words,
        await send("presB"),
        (await list("presA"))[0].closed,
      ],
      ["open", "none", "none", true, "ok", false],
    );
  });

  const roster = async (name, channel = DM) =>
    (
      await one(`select shared_conversation_people($1, $2) as j`, [
        channel,
        U[name],
      ])
    ).j;
  check(
    "the two people, with what a card shows and which one is a council's",
    [
      (await roster("presB")).people,
      (await roster("presB")).chapters.map((c) => c.name),
    ],
    [
      ["presA", "presB"].map((name) => ({
        bio: `bio of ${name}`,
        here: true,
        name,
        title: `Archon ${HOME[name]}`,
        council: false,
        user_id: U[name],
        avatar_url: null,
        chapter_id: CHAPTER[HOME[name]],
        class_year: 2027,
        chapter_name: HOME[name] === "A" ? "Alpha" : "Beta",
      })),
      ["Alpha", "Beta"],
    ],
  );
  const NEWS = (
    await one(
      `select id from chat_channels where chapter_id = $1 and type = 'COUNCIL_ANNOUNCEMENTS'`,
      [COUNCIL],
    )
  ).id;
  check(
    "a council's channel gives nobody's class year or bio",
    [
      ...new Set(
        (await roster("socA", NEWS)).people.flatMap((p) => [
          p.class_year,
          p.bio,
        ]),
      ),
    ],
    [null],
  );

  // ── Read receipts ─────────────────────────────────────────────────────────

  await undone(async () => {
    const statuses = [];
    const status = async (sql, params) => {
      if (sql) await q(sql, params);
      statuses.push((await list("presA"))[0].latest.read_status);
    };
    await send("presA");
    await status();
    await status(
      `insert into channel_read_receipts (channel_id, user_id, last_read_at) values ($1, $2, now() + interval '1 day')
       on conflict (channel_id, user_id) do update set last_read_at = excluded.last_read_at`,
      [DM, U.presB],
    );
    for (const name of ["presA", "presB"]) {
      await status(
        `insert into user_settings (user_id, read_receipts) values ($1, false)
         on conflict (user_id) do update set read_receipts = false`,
        [U[name]],
      );
      await status(`update user_settings set read_receipts = true where user_id = $1`, [U[name]]);
    }
    await status(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [U.presB, U.presA]);
    check(
      "read shows once they read it, with both switches on, and not after a block",
      statuses,
      ["sent", "read", "sent", "read", "sent", "read", "sent"],
    );
  });

  // ── Hiding ────────────────────────────────────────────────────────────────

  await undone(async () => {
    const mine = async () => {
      const [r] = await list("presA");
      return [r.hidden, Number(r.unread_count)];
    };
    const seen = [await mine()];
    const receipts = await q(`select * from hide_direct_message($1, $2, $3)`, [DM, A, U.presA]);
    // The messages so far carry times after this transaction's now().
    await q(`update channel_read_receipts set hidden_at = now() + interval '1 hour', last_read_at = now() + interval '1 hour'`);
    seen.push(await mine());
    seen.push([(await list("presB"))[0].hidden]);
    await startRow("presA", "A", "presB", "B");
    seen.push(await mine());
    await q(`update channel_read_receipts set hidden_at = now() + interval '1 hour'`);
    const later = (by, end) =>
      q(
        `insert into chat_messages (id, channel_id, sender_id, content, from_chapter_id, created_at)
         values ($1, $2, $3, 'later', $4, now() + interval '2 hours')`,
        [id(end), DM, U[by], CHAPTER[HOME[by]]],
      );
    await q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [U.presA, U.presB]);
    await later("presB", "91");
    seen.push(await mine());
    await q(`delete from user_blocks`);
    seen.push(await mine());
    check(
      "hidden for one person until they open it again or someone they haven't blocked writes",
      [receipts.length, seen],
      [
        1,
        [
          [false, 1],
          [true, 0],
          [false],
          [false, 0],
          [true, 0],
          [false, 1],
        ],
      ],
    );
  });

  // ── Blocks ────────────────────────────────────────────────────────────────

  const block = (by, about) =>
    q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [U[by], U[about]]);
  await undone(async () => {
    const sees = async () => [
      await reach("socA", "A", "socB", "B"),
      await found("socA", "socb"),
      await card("socA", "socB", "B").then((rows) => rows.length),
    ];
    const before = await sees();
    await block("socB", "socA");
    check("nobody can tell that someone blocked them", await sees(), before);

    // What socB, who blocked socA, is told before and after socA writes.
    const told = async () => [
      await startRow("socB", "B", "socA", "A"),
      await startRow("socB", "B", id("99"), "A"),
      await card("socB", "socA", "A"),
      await listed("socB"),
      await found("socB", "soca"),
    ];
    const silent = await told();
    const { channel_id: SOC, created: made } = await startRow("socA", "A", "socB", "B");
    const opened = await told();
    const wrote = await send("socA", {}, SOC);
    check(
      "and the one who blocked is told the same before and after they write",
      [
        made,
        wrote,
        JSON.stringify(opened) === JSON.stringify(silent),
        JSON.stringify(await told()) === JSON.stringify(silent),
        silent,
        (await list("socA"))[0].latest.read_status,
        (await one(`select shared_blockers_among($1, $2) as x`, [U.socA, [U.socB]])).x.length,
      ],
      [
        true,
        "ok",
        true,
        true,
        [
          { refused: "not_found", ask_first: false },
          { refused: "not_found", ask_first: false },
          [],
          [],
          [],
        ],
        "sent",
        1,
      ],
    );
    await q(`insert into chat_shared_stops (user_id) values ($1)`, [U.socB]);
    check(
      "whatever their own state",
      await start("socB", "B", "socA", "A"),
      "stopped",
    );
    await q(`delete from chat_shared_stops`);
    await q(`delete from user_blocks`);
    check(
      "unblocking them brings it back",
      [await listed("socB"), (await card("socB", "socA", "A"))[0].channel_id === SOC],
      [[["socA", "Alpha", "Social chair"]], true],
    );
  });
  await undone(async () => {
    await block("presA", "presB");
    const [row] = await list("presA");
    const [shown] = await card("presA", "presB", "B");
    check(
      "blocking someone keeps the conversation, without their words, and hides them from the finder",
      [
        Number(row.unread_count),
        nameOf[row.latest.sender_id],
        await found("presA", "presb"),
        shown.blocked,
        shown.channel_id === DM,
        await startRow("presA", "A", "presB", "B"),
      ],
      [
        0,
        "presA",
        [],
        true,
        true,
        { created: false, accepted: false, channel_id: DM },
      ],
    );
  });

  // ── When someone leaves or changes ────────────────────────────────────────

  const open = async (name) => {
    const { words, topic, list: l, seat, people, audience } = await gets(
      name,
      HOME[name],
    );
    return { words, topic, list: l, seat, people, audience };
  };
  const IN = { words: true, topic: true, list: 1, seat: 1, people: true, audience: 1 };
  const OUT = { words: false, topic: false, list: 0, seat: 0, people: false, audience: 0 };
  /** What the other person's row says. */
  const other = async (name) => {
    const [r] = await list(name);
    return [r.name, r.chapter_name, r.title, r.closed, r.texts_left];
  };
  for (const [left, stays, c, keys] of [
    ["presA", "presB", "A", ["presA"]],
    ["presB", "presA", "B", ["presB"]],
  ]) {
    await undone(async () => {
      const [person] = await other(stays);
      await leave(left, c);
      check(
        `${left} leaves: they lose it at once and the other keeps it, read only`,
        [await open(left), await open(stays), await other(stays)],
        [OUT, IN, [person, c === "A" ? "Alpha" : "Beta", null, true, null]],
      );
      await db.exec("delete from realtime.sent");
      await send(stays);
      check(
        "nothing said after reaches them",
        (await q(`select topic from realtime.sent where event = 'message'`)).map(
          (r) => nameOf[r.topic.slice("inbox:".length)],
        ),
        [stays],
      );
      check(
        "their name stays on their words, and there is no card to open",
        [
          (await roster(stays)).people
            .filter((p) => !p.here)
            .map((p) => [p.name, p.title, p.class_year, p.bio]),
          await card(stays, left, c),
        ],
        [[[left, null, null, null]], []],
      );
      await join(left, c, keys, "2026-12-01");
      check(
        "coming back gives it back, whole",
        [await open(left), (await other(stays))[3]],
        [IN, false],
      );
      await q(`update members set created_at = now() where user_id = $1`, [U[left]]);
      check(
        "and the 24 hours start again, for starting only",
        [
          await start(left, c, "presD", "D"),
          await start(left, c, stays, HOME[stays]),
          await send(left),
        ],
        ["too_new", false, "ok"],
      );
    });
  }
  await undone(async () => {
    const { channel_id: EMPTY } = await startRow("presB", "B", "presD", "D");
    await role("gradB", "B", "Grad", VIEW, "ALUMNI");
    await give("presB", "B", ["gradB"]);
    check(
      "an alum reads and replies, and can't start one, not even one they left empty",
      [
        await open("presB"),
        await send("presB"),
        (await other("presA"))[3],
        await start("presB", "B", "execB", "B"),
        await start("presB", "B", "presD", "D"),
        await send("presB", {}, EMPTY),
        await start("presD", "D", "presB", "B"),
        (await list("presD")).length,
      ],
      [IN, "ok", false, "not_found", false, "FR404", "not_found", 0],
    );
  });
  await undone(async () => {
    await role("bareB", "B", "Bare", []);
    await give("presB", "B", ["bareB"]);
    check(
      "someone whose roles no longer let them see members is out of it, as if they left",
      [await open("presB"), await open("presA"), await other("presA")],
      [OUT, IN, ["presB", "Beta", null, true, null]],
    );
  });
  await undone(async () => {
    await give("presB", "B", ["memB"]);
    const lost = [await other("presA"), await open("presB"), await send("presB")];
    const cardAfter = await card("presA", "presB", "B");
    await give("presB", "B", ["socB"]);
    check(
      "losing a job or getting another changes the tag and nothing else",
      [
        lost,
        [cardAfter.length, cardAfter[0].title, cardAfter[0].channel_id === DM],
        await other("presA"),
      ],
      [
        [["presB", "Beta", null, false, null], IN, "ok"],
        [1, null, true],
        ["presB", "Beta", "Social chair", false, null],
      ],
    );
  });
  for (const status of ["suspended", "ended"]) {
    await undone(async () => {
      await q(
        `update council_chapters set status = $3 where council_id = $1 and chapter_id = $2`,
        [COUNCIL, B, status],
      );
      check(
        `the chapter's place in the council is ${status}: no job channel, the conversation stays, nobody new`,
        [
          (
            await q(
              `select 1 from chat_shared_seats($1, $2) s where s.channel ->> 'type' <> 'SHARED_DM'`,
              [U.presB, B],
            )
          ).length,
          await open("presB"),
          await open("presA"),
          await send("presB"),
          await send("presA"),
          await reach("presD", "D", "presB", "B"),
          await state("presB"),
        ],
        [0, IN, IN, "ok", "ok", "none", "unchecked"],
      );
    });
  }
  await undone(async () => {
    await q(`update chapters set name = 'Beta Renamed' where id = $1`, [B]);
    await q(`delete from chapters where id = $1`, [B]);
    check(
      "a deleted chapter: the other side keeps what was said, read only, under its last name",
      [
        await open("presA"),
        await other("presA"),
        await open("presB"),
        (await roster("presA")).people
          .filter((p) => p.name === "presB")
          .map((p) => [p.here, p.chapter_id, p.chapter_name, p.council]),
        await card("presA", "presB", "B"),
      ],
      [
        IN,
        ["presB", "Beta Renamed", null, true, null],
        OUT,
        [[false, null, "Beta Renamed", false]],
        [],
      ],
    );
  });
  await undone(async () => {
    const { channel_id: WITH_COUNCIL } = await startRow("presA", "A", "officer", "C");
    await send("presA", {}, WITH_COUNCIL);
    const council = (await roster("presA", WITH_COUNCIL)).people.map((p) => [
      p.name,
      p.title,
      p.council,
    ]);
    const live = (await listed("officer"))[0];
    await q(`delete from chapters where id = $1`, [COUNCIL]);
    check(
      "a deleted council: its channels go, a chapter's conversation stays, and one with its officer closes",
      [
        council,
        live,
        (await q(`select 1 from chat_channels where type like 'COUNCIL%'`)).length,
        (await list("presA"))
          .map((r) => [r.name, r.chapter_name, r.closed])
          .sort(),
        await send("presB"),
      ],
      [
        [
          ["officer", "VP", true],
          ["presA", "Archon A", false],
        ],
        ["presA", "Alpha", "Archon A"],
        0,
        [
          ["officer", "IFC", true],
          ["presB", "Beta", false],
        ],
        "ok",
      ],
    );
  });
  const report = async (by, about, channel = DM, c = HOME[by]) =>
    (
      await one(
        `select report_shared_person($1, $2, $3, $4, 'harassment', 'a note') as r`,
        [U[by], CHAPTER[c], channel, U[about]],
      )
    ).r;
  await undone(async () => {
    await block("presA", "presB");
    await block("presB", "presA");
    const { id: reportId } = await report("presA", "presB");
    await q(`update users set deleted_at = now(), display_name = 'Deleted User' where id = $1`, [U.presB]);
    check(
      "a deleted account: its place and its blocks go, its words stay with no chapter",
      [
        await other("presA"),
        (await list("presA"))[0].user_id,
        (await q(`select 1 from chat_channel_seats where user_id = $1`, [U.presB])).length,
        (
          await q(
            `select distinct from_chapter_id from chat_messages where sender_id = $1 and channel_id = $2`,
            [U.presB, DM],
          )
        ).map((r) => r.from_chapter_id),
        (await roster("presA")).people.map((p) => [p.name, p.here]),
        (await q(`select blocker_user_id from user_blocks`)).map((r) => nameOf[r.blocker_user_id]),
        (await q(`select 1 from chat_message_reports where id = $1`, [reportId])).length,
        await open("presA"),
      ],
      [
        ["Deleted User", null, null, true, null],
        null,
        0,
        [null],
        [
          ["Deleted User", false],
          ["presA", true],
        ],
        ["presA"],
        1,
        IN,
      ],
    );
  });
  await undone(async () => {
    const { channel_id: NEW } = await startRow("presA", "A", "presD", "D");
    await send("presA", {}, NEW);
    const row = async (channel = NEW) => {
      const r = (await list("presA")).find((r) => r.channel_id === channel);
      return [r.texts_left, r.they_wrote];
    };
    const before = await row();
    await leave("presD", "D");
    check(
      "a closed conversation counts no texts down, in the list or the seat, and never says someone wrote who didn't",
      [
        before,
        await row(),
        (await row(DM))[1],
        (
          await one(
            `select closed, texts_left from chat_shared_seats($1, $2, $3)`,
            [U.presA, A, [NEW]],
          )
        ),
      ],
      [[2, false], [null, false], true, { closed: true, texts_left: null }],
    );
  });

  // ── Reports ───────────────────────────────────────────────────────────────

  await undone(async () => {
    const { channel_id: QUIET } = await startRow("presA", "A", "presD", "D");
    check(
      "a report needs a seat and something said",
      [
        await report("presA", "presD", QUIET),
        await report("presA", "presA"),
        await report("officer", "presB"),
        await report("presA", "presB", DM, "B"),
        await report("socA", "presA", NEWS),
      ],
      [{ refused: "nothing_said" }, null, null, null, null],
    );
  });
  await undone(async () => {
    for (let n = 0; n < 11; n += 1) await send("presB", { content: `said ${n}` });
    const withFile = lastId();
    await q(
      `insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type, byte_size)
       values ($1, $2, 'chat-attachments', $3, 'a.png', 'image/png', 5)`,
      [withFile, DM, `shared/${DM}/a.png`],
    );
    await send("presB", { content: "taken back" });
    await q(`update chat_messages set is_deleted = true where id = $1`, [lastId()]);
    const first = await report("presA", "presB");
    const again = await report("presA", "presB");
    await q(`update chat_messages set content = 'edited', is_deleted = true where sender_id = $1`, [U.presB]);
    const read = async (reviewer) =>
      (await one(`select frapp_reports($1) as r`, [U[reviewer]])).r;
    const [row] = await read("officer");
    check(
      "their last 10 messages and files are kept as they were, once however often it is pressed",
      [
        first.created,
        again,
        row.messages.map((m) => m.content),
        Object.keys(row.messages[0]).sort(),
        row.attachments.map((a) => [a.message_id === withFile, a.storage_path === `shared/${DM}/a.png`]),
      ],
      [
        true,
        { id: first.id, created: false },
        Array.from({ length: 10 }, (_, n) => `said ${n + 1}`),
        ["content", "created_at", "id", "kind"],
        [[true, true]],
      ],
    );
    check(
      "the team reads where and who",
      [
        row.channel_type,
        row.council_id,
        row.message_id,
        row.words,
        row.person_name,
        row.person_chapter_name,
        row.reported_by_name,
        row.reported_by_chapter_name,
        row.can_stop,
        (await read("presA")).length,
        (await read("presB")).length,
        (await q(`select 1 from claim_shared_report_mail(10)`)).length,
      ],
      [
        "SHARED_DM",
        null,
        null,
        null,
        "presB",
        "Beta",
        "presA",
        "Alpha",
        true,
        0,
        0,
        1,
      ],
    );
    await q(`update chat_message_reports set status = 'reviewed' where id = $1`, [first.id]);
    check(
      "a new one once that is closed",
      await report("presA", "presB"),
      { refused: "nothing_said" }, // Everything they said is deleted by now.
    );
  });

  // ── Who may call what ─────────────────────────────────────────────────────

  const NEW = `('chapters_leave_shared_seats', 'chapter_officers', 'council_managers', 'chapters_checked_at',
    'chapter_active_schools', 'chapter_checked_schools', 'check_school_chapter', 'shared_chat_stopped',
    'chat_can_be_reached', 'shared_finder_state', 'chat_reach_people', 'chat_reach',
    'find_people_between_chapters', 'find_chapters_between', 'shared_title', 'chat_seat_is_live',
    'shared_first_texts', 'shared_texts_left', 'chat_shared_seats', 'shared_dm_shown', 'start_shared_dm',
    'chat_messages_first_texts', 'shared_dms', 'person_between_chapters', 'report_shared_person')`;
  const callable = async (who) =>
    (
      await q(
        `select proname from pg_proc
          where pronamespace = 'public'::regnamespace and proname in ${NEW}
            and has_function_privilege($1, oid, 'execute') order by proname collate "C"`,
        [who],
      )
    ).map((r) => r.proname);
  check(
    "the API calls these and nothing else here, and no client calls any",
    [
      (await q(`select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ${NEW}`)).length,
      await callable("service_role"),
      await callable("authenticated"),
      await callable("anon"),
    ],
    [
      25,
      [
        "chat_shared_seats",
        "find_chapters_between",
        "find_people_between_chapters",
        "person_between_chapters",
        "report_shared_person",
        "shared_dms",
        "shared_finder_state",
        "start_shared_dm",
      ],
      [],
      [],
    ],
  );
} catch (e) {
  miss();
  console.log(
    `ERR   messages between chapters\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`,
  );
} finally {
  await db.exec("rollback");
}
