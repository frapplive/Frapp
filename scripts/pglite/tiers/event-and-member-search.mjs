import { db, miss } from "../harness.mjs";

// ─── Functional: people and events are found as the name is typed (#9019) ────
//
// 20261225015515 adds `search_events` and `search_members`, the Events and
// Members sources of `GET /v1/search`. Replay proves nothing about what they
// find, so this tier seeds two chapters and checks the header's promises:
//
//   - each word typed must start a word of the name, in any order, whatever
//     its alphabet, accents, apostrophes and hyphens, English stop words
//     included ("will" finds Will, "for" finds Formal);
//   - what the full-text query found still comes back: stems, descriptions,
//     quoted phrases, `or` and a leading `-`, and an excluded word never
//     brings its event back;
//   - stray punctuation and a search that leaves no words are never an error and
//     never match everything;
//   - nothing comes from another chapter, and an email is never matched;
//   - the order, since the list is cut at the limit, and that reading on from
//     an offset neither repeats nor skips an event.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: people and events as the name is typed (#9019) ===",
);
{
  const A = "a9019000-0000-4000-8000-00000000000a";
  const B = "a9019000-0000-4000-8000-00000000000b";
  const results = [];
  const same = (name, got, want) =>
    results.push({
      name,
      ok: got.join(" | ") === want.join(" | "),
      detail: { got, want },
    });

  const people = async (query, { chapter = A, limit = 20 } = {}) =>
    (
      await db.query(
        `select u.display_name from search_members($1, $2, $3) m join users u on u.id = m.user_id`,
        [chapter, query, limit],
      )
    ).rows.map((row) => row.display_name);
  const events = async (query, { chapter = A, limit = 20, offset = 0 } = {}) =>
    (
      await db.query(`select name from search_events($1, $2, $3, $4)`, [
        chapter,
        query,
        limit,
        offset,
      ])
    ).rows.map((row) => row.name);

  const NAMES = [
    "Jordan Smith",
    "Will Baker",
    "Don Draper",
    "José Núñez",
    "Sean O'Brien",
    "Jean-Luc Picard",
    "Beth Annis",
    "Anna Cole",
    "Hannah Ray",
    "Ann Lee",
    "Jordan Orson",
    "Phạm Văn Đức",
    "Zoë Strauß",
    // The same letter as é, typed as e and a mark of its own.
    "Rene\u0301 Dubois",
    "Анна Иванова",
    "李小龙",
  ];

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${A}', 'A', 'U'), ('${B}', 'B', 'U');
    `);
    const join = async (chapter, name, email) =>
      db.query(
        `with u as (
           insert into users (id, supabase_auth_id, email, display_name)
           values (gen_random_uuid(), gen_random_uuid(), $2, $3) returning id
         )
         insert into members (user_id, chapter_id, role_ids) select id, $1, '{}' from u`,
        [chapter, email, name],
      );
    for (const [i, name] of NAMES.entries())
      await join(A, name, `zebra${i}@example.com`);
    await join(B, "Jordan Other", "other@example.com");

    // [name, description, days from now]. No two of these start together: a tie
    // falls to the random id, and the order below would pass by luck.
    const EVENTS = [
      ["Highway Cleanup", null, 9],
      ["Highway Cleanup", null, 2],
      ["Highway Cleanup", null, -3],
      ["Highway Cleanup", null, -30],
      ["Dinner", "Take the highway shuttle", 1],
      ["Formal at the Lake House", null, 5],
      ["Theta Mixer", null, 6],
      ["Rush - Round 1", null, 7],
      ["Weekly Meeting", null, 8],
      ["Bake Sale", "We meet at noon", 1.2],
      ["Trivia", "Bring cleats and high socks", 1.4],
      ["🎉Founder's Day", null, 10],
      ["Q&A with Alumni", null, 11],
    ];
    const add = async (chapter, [name, description, days]) =>
      db.query(
        `insert into events (chapter_id, name, description, start_time, end_time)
         values ($1, $2, $3, now() + $4 * interval '1 day', now() + $4 * interval '1 day' + interval '1 hour')`,
        [chapter, name, description, days],
      );
    for (const event of EVENTS) await add(A, event);
    await add(B, ["Highway Other", null, 1]);

    // People.
    for (const [query, want] of [
      ["jor", ["Jordan Orson", "Jordan Smith"]],
      ["JORD", ["Jordan Orson", "Jordan Smith"]],
      // `or` is an operator only once a word follows it.
      ["jor or", ["Jordan Orson"]],
      ["smi", ["Jordan Smith"]],
      ["smi jor", ["Jordan Smith"]],
      ["jordan smith", ["Jordan Smith"]],
      ["wil", ["Will Baker"]],
      ["will", ["Will Baker"]],
      ["don", ["Don Draper"]],
      ["jose nun", ["José Núñez"]],
      ["José", ["José Núñez"]],
      ["o'br", ["Sean O'Brien"]],
      ["o’br", ["Sean O'Brien"]],
      ["obrien", ["Sean O'Brien"]],
      ["brien", ["Sean O'Brien"]],
      ["bri", ["Sean O'Brien"]],
      ["o bri", ["Sean O'Brien"]],
      ["sean o'", ["Sean O'Brien"]],
      ["pham", ["Phạm Văn Đức"]],
      ["Phạ", ["Phạm Văn Đức"]],
      ["duc", ["Phạm Văn Đức"]],
      ["zoe strauss", ["Zoë Strauß"]],
      ["rene", ["Rene\u0301 Dubois"]],
      ["ren\u00e9", ["Rene\u0301 Dubois"]],
      ["ива", ["Анна Иванова"]],
      ["ИВАНОВА анн", ["Анна Иванова"]],
      ["李小", ["李小龙"]],
      // A word in another alphabet still has to match.
      ["Anna Иванова", []],
      ["jean-l", ["Jean-Luc Picard"]],
      ["jordan baker", []],
      ["ordan", []],
    ]) {
      same(`people: ${query}`, await people(query), want);
    }
    same(
      "people whose name starts with it come first, then A to Z; Hannah isn't one",
      await people("ann"),
      ["Ann Lee", "Anna Cole", "Beth Annis"],
    );
    same(
      "the limit keeps the best matches",
      await people("ann", { limit: 2 }),
      ["Ann Lee", "Anna Cole"],
    );
    same(
      "another chapter's people are never found",
      await people("jor", { chapter: B }),
      ["Jordan Other"],
    );
    same("an email is never matched", await people("zebra"), []);

    // Events.
    const highway = Array(4).fill("Highway Cleanup");
    for (const [query, want] of [
      ["highwa", highway],
      // By name before by description, though that one is sooner.
      ["high", [...highway, "Trivia"]],
      ["clean high", highway],
      ["highway", [...highway, "Dinner"]],
      ["for", ["Formal at the Lake House"]],
      ["the", ["Theta Mixer", "Formal at the Lake House"].reverse()],
      ["formal at the la", ["Formal at the Lake House"]],
      ["rush rou", ["Rush - Round 1"]],
      ["founders d", ["🎉Founder's Day"]],
      ["founder's d", ["🎉Founder's Day"]],
      ["q&a", ["Q&A with Alumni"]],
      ["q&a wi", ["Q&A with Alumni"]],
      ["meetin", ["Weekly Meeting"]],
      // The stem, by name before by description though that one is sooner.
      ["meetings", ["Weekly Meeting", "Bake Sale"]],
    ]) {
      same(`events: ${query}`, await events(query), want);
    }
    same(
      "another chapter's events are never found",
      await events("highw", { chapter: B }),
      ["Highway Other"],
    );
    const days = (
      await db.query(
        `select round(extract(epoch from start_time - now()) / 86400)::int as days from search_events($1, 'highway', 20)`,
        [A],
      )
    ).rows.map((row) => row.days);
    same(
      "soonest ahead first, then the latest past, then by description",
      days,
      [2, 9, -3, -30, 1],
    );

    const read = [];
    for (let offset = 0; offset < 8; offset += 2) {
      read.push(...(await events("high", { limit: 2, offset })));
    }
    same("reading on neither repeats nor skips", read, [...highway, "Trivia"]);

    // The operators, which the full-text query alone answers.
    for (const [query, want] of [
      ['"highway cleanup"', highway],
      ['"cleanup highway"', []],
      ["theta or formal", ["Formal at the Lake House", "Theta Mixer"]],
      ["highway -cleanup", ["Dinner"]],
      ["cleanup (-highway)", []],
      [
        "-highway",
        [
          "Bake Sale",
          "Trivia",
          "Formal at the Lake House",
          "Theta Mixer",
          "Rush - Round 1",
          "Weekly Meeting",
          "🎉Founder's Day",
          "Q&A with Alumni",
        ],
      ],
    ]) {
      same(`operator: ${query}`, await events(query), want);
    }
    for (const query of [
      "!!!",
      "|:|",
      "'''",
      '"',
      "%",
      "___",
      "🎉🎉🎉",
      "",
      "\\",
      "(x:*y",
    ]) {
      same(
        `nothing, and no error: ${JSON.stringify(query)}`,
        [...(await events(query)), ...(await people(query))],
        [],
      );
    }
    same(
      "a null query finds nothing",
      [...(await events(null)), ...(await people(null))],
      [],
    );
  } catch (e) {
    results.push({
      name: "event and member search scenario ran",
      ok: false,
      detail: String(e?.message ?? e).split("\n")[0],
    });
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
