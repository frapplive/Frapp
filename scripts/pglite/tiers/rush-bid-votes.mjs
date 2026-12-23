import { db, miss } from "../harness.mjs";

// ─── Functional: the chapter votes on bids (20261223155246, #7674) ──────────
//
// A vote decides who the chapter gives a bid to, on a secret ballot, so this
// tier runs whole votes and reads back what each function answered, what is
// stored and what was signalled: who is put to a vote, who may answer, every
// way of counting, both ways of running one, what ends a name, and what is left
// of a ballot afterwards. `realtime.send` is a stand-in that records its
// arguments: PGlite has no `realtime` schema. Who may hear how many have voted
// is asked here of the function that decides it; that each topic asks its own
// is `apps/web/lib/realtime/change-topics.spec.ts`'s to prove. PGlite is one
// connection, so a ballot that races a close is read here only as the lock each
// takes.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: the chapter votes on bids (20261223155246_bid_votes) ===",
);
{
  const id = (group, n) =>
    `b7674000-0000-4000-8${String(group).padStart(3, "0")}-${String(n).padStart(12, "0")}`;
  const CH = id(1, 1);
  const OTHER = id(1, 2);
  // Member n of the chapter holds the role of every electorate at least n big,
  // so picking the role picks how many people vote.
  const SIZES = [1, 2, 3, 47, 51];
  const EMPTY_ROLE = id(2, 101);
  const ROLE = {
    0: EMPTY_ROLE,
    ...Object.fromEntries(SIZES.map((size) => [size, id(2, size)])),
  };
  const ACTIVES = id(2, 100);
  const OTHER_ROLE = id(2, 102);
  const person = (n) => id(3, n);
  const PEOPLE = Array.from({ length: 51 }, (_, i) => person(i + 1));
  const RUNNER = person(51);
  // Runs votes in another chapter, and nothing in this one.
  const OUTSIDER = person(900);
  // Three prospects in the board's order, and one in the same stage who has an
  // account.
  const P = { ana: id(4, 1), ben: id(4, 2), cam: id(4, 3) };
  const LINKED = id(4, 17);
  const READY = [P.ana, P.ben, P.cam];
  const FORM = id(5, 1);

  const results = [];
  // jsonb hands keys back in its own order, so they are compared sorted.
  const sorted = (_key, v) =>
    v?.constructor === Object
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v;
  const check = (name, got, want) => {
    const [a, b] = [JSON.stringify(got, sorted), JSON.stringify(want, sorted)];
    results.push({ name, ok: a === b, detail: `got ${a}, want ${b}` });
  };
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const value = async (sql, params = []) =>
    Object.values((await rows(sql, params))[0] ?? {})[0] ?? null;
  /** The database's refusal of `sql`, or null; the transaction carries on. */
  const refusal = async (sql, params = []) => {
    await db.exec("savepoint refused");
    try {
      await db.query(sql, params);
      return null;
    } catch (error) {
      return `${error?.message ?? error} ${error?.detail ?? ""}`;
    } finally {
      await db.exec("rollback to savepoint refused");
    }
  };

  const start = (mode, closesAt = null, chapter = CH) =>
    value(
      `select start_rush_bid_vote($1, $2, $3, now() + $4::text::interval)`,
      [chapter, RUNNER, mode, closesAt],
    );
  const cast = (name, voter, answer, chapter = CH) =>
    value(`select cast_rush_bid_vote($1, $2, $3, $4)`, [
      chapter,
      name,
      voter,
      answer,
    ]);
  const open = (name) =>
    value(`select open_rush_bid_vote_name($1, $2)`, [CH, name]);
  const skip = (name) =>
    value(`select skip_rush_bid_vote_name($1, $2)`, [CH, name]);
  const close = (vote, name = null) =>
    value(`select close_rush_bid_vote($1, $2, $3)`, [CH, vote, name]);
  const extend = (vote) =>
    value(`select extend_rush_bid_vote($1, $2)`, [CH, vote]);
  const end = (vote) => value(`select end_rush_bid_vote($1, $2)`, [CH, vote]);
  const settleDue = async (chapter = null) =>
    (await value(`select settle_due_rush_bid_votes($1)`, [chapter])).votes;
  const record = (picked) =>
    value(`select record_rush_bid_vote_results($1, $2, $3::jsonb)`, [
      CH,
      RUNNER,
      JSON.stringify(picked),
    ]);

  /** The names of a vote in order. */
  const names = (vote) =>
    rows(
      `select n.*, (select count(*)::int from rush_bid_vote_ballots b where b.name_id = n.id) as ballots,
              (select count(*)::int from rush_bid_vote_voters w where w.name_id = n.id) as voters
         from rush_bid_vote_names n where vote_id = $1 order by position`,
      [vote],
    );
  const statuses = async (vote) => (await names(vote)).map((n) => n.status);
  const voteStatus = (vote) =>
    value(`select status from rush_bid_votes where id = $1`, [vote]);
  const rules = (set) =>
    db.query(
      `update rush_settings
          set vote_role_ids = $2, vote_quorum_percent = $3, vote_pass_percent = $4,
              vote_can_abstain = $5, vote_names_seen_by = $6
        where chapter_id = $1`,
      [
        CH,
        set.voters === null ? null : [ROLE[set.voters ?? 3]],
        set.quorum ?? 50,
        set.pass ?? 67,
        set.abstain ?? true,
        set.names ?? "nobody",
      ],
    );
  /** Ballots from the end of an electorate. */
  const answers = async (name, size, { yes = 0, no = 0, abstain = 0 }) => {
    const said = [
      ...Array(yes).fill("yes"),
      ...Array(no).fill("no"),
      ...Array(abstain).fill("abstain"),
    ];
    for (const [i, answer] of said.entries()) {
      const { ok, reason } = await cast(name, person(size - i), answer);
      if (!ok) throw new Error(`ballot ${i + 1} refused: ${reason}`);
    }
  };
  /** Runs `act` and returns what it signalled, beside its own answer. */
  const signalled = async (act) => {
    await db.exec("delete from realtime.sent");
    const answer = await act();
    const sent = await rows("select * from realtime.sent");
    return { answer, sent };
  };
  /** What `act` left is undone after it, so each part starts from the fixture. */
  const part = async (act) => {
    await db.exec("savepoint part");
    try {
      await act();
    } finally {
      await db.exec("rollback to savepoint part");
    }
  };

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
        ('${CH}', 'Bid vote', 'U'), ('${OTHER}', 'Bid vote other', 'U');
      delete from roles where chapter_id in ('${CH}', '${OTHER}');
      insert into roles (id, chapter_id, name, system_key, permissions) values
        ('${ACTIVES}', '${CH}', 'Renamed Actives', 'MEMBER', '{members:view}'),
        ('${EMPTY_ROLE}', '${CH}', 'Nobody holds this', null, '{}'),
        ('${OTHER_ROLE}', '${OTHER}', 'Actives', 'MEMBER', '{*}'),
        ${SIZES.map((size) => `('${ROLE[size]}', '${CH}', 'First ${size}', null, '{}')`).join(", ")};
      insert into users (id, supabase_auth_id, email)
      select u, gen_random_uuid(), 'bidvote-' || right(u::text, 12) || '@example.com'
        from unnest('{${[...PEOPLE, OUTSIDER].join(",")}}'::uuid[]) u;
      insert into members (user_id, chapter_id, role_ids) values
        ${PEOPLE.map(
          (user, i) =>
            `('${user}', '${CH}', '{${SIZES.filter((size) => i < size)
              .map((size) => ROLE[size])
              .join(",")}}')`,
        ).join(", ")},
        ('${OUTSIDER}', '${OTHER}', '{${OTHER_ROLE},${ROLE[3]}}');
      insert into rush_settings (chapter_id, vote_role_ids) values ('${CH}', '{${ROLE[3]}}');
      delete from rush_stages where chapter_id = '${CH}';
      insert into rush_stages (chapter_id, key, label, category, position, hidden) values
        ('${CH}', 'met', 'Met', 'met', 1, false),
        ('${CH}', 'bid_late', 'Second look', 'bid_ready', 5, false),
        ('${CH}', 'bid', 'Bid ready', 'bid_ready', 4, false),
        ('${CH}', 'bid_off', 'Taken off', 'bid_ready', 3, true),
        ('${CH}', 'closed', 'Closed', 'closed', 9, false);
      insert into rush_candidates
        (id, chapter_id, display_name, created_by, stage, created_at, user_id, bid_state, closed_reason, withdrew_at) values
        ('${P.cam}', '${CH}', 'Cam', '${RUNNER}', 'bid_late', '2026-12-09', null, 'none', null, null),
        ('${P.ben}', '${CH}', 'Ben', '${RUNNER}', 'bid', '2026-12-01', null, 'none', null, null),
        ('${P.ana}', '${CH}', 'Ana', '${RUNNER}', 'bid', '2026-12-02', null, 'none', null, null),
        ('${LINKED}', '${CH}', 'Has an account', '${RUNNER}', 'bid', '2026-12-03', '${person(1)}', 'none', null, null),
        ('${id(4, 11)}', '${CH}', 'Still met', '${RUNNER}', 'met', '2026-12-03', null, 'none', null, null),
        ('${id(4, 12)}', '${CH}', 'Bid given', '${RUNNER}', 'bid', '2026-12-03', null, 'extended', null, null),
        ('${id(4, 13)}', '${CH}', 'Joined', '${RUNNER}', 'bid', '2026-12-03', null, 'accepted', null, null),
        ('${id(4, 14)}', '${CH}', 'Withdrew once', '${RUNNER}', 'bid', '2026-12-03', null, 'none', null, now()),
        ('${id(4, 15)}', '${CH}', 'Closed', '${RUNNER}', 'closed', '2026-12-03', null, 'none', 'no_response', null),
        ('${id(4, 16)}', '${CH}', 'In a hidden stage', '${RUNNER}', 'bid_off', '2026-12-03', null, 'none', null, null);
    `);

    // ── Starting ──────────────────────────────────────────────────────────
    await part(async () => {
      const { answer, sent } = await signalled(() => start("room"));
      const list = await names(answer.vote_id);
      check(
        "a vote takes everyone Bid ready, in the board's order, and nobody else",
        list.map((n) => n.candidate_id),
        READY,
      );
      check(
        "in the room only the first name opens",
        list.map((n) => n.status),
        ["open", "waiting", "waiting"],
      );
      check(
        "a start answers how many names and who may vote on the open one",
        [answer.ok, answer.names, answer.voter_ids.sort()],
        [true, 3, [person(1), person(2), person(3)]],
      );
      check(
        "a start sends one contentless signal on the chapter's topic",
        sent,
        [
          {
            payload: {},
            event: "change",
            topic: `bid-vote:${CH}`,
            private: true,
          },
        ],
      );
      check(
        "a second start is refused with the vote that runs",
        await start("until", "1 day"),
        { ok: false, reason: "already_running", vote_id: answer.vote_id },
      );
      check(
        "the table itself holds a chapter to one running vote",
        /rush_bid_votes_one_running/.test(
          await refusal(
            `insert into rush_bid_votes (chapter_id, mode) values ($1, 'room')`,
            [CH],
          ),
        ),
        true,
      );
    });
    await part(async () => {
      const { answer } = await signalled(() => start("until", "1 day"));
      const list = await names(answer.vote_id);
      check(
        "until a time every name opens, each with a list of its own",
        list.map((n) => [n.status, n.eligible, n.voters]),
        Array(3).fill(["open", 3, 3]),
      );
      check(
        "a day vote's voters are each person once",
        answer.voter_ids.sort(),
        [person(1), person(2), person(3)],
      );
    });
    check(
      "a closing time is 5 minutes to 14 days ahead",
      [
        await start("until", null),
        await start("until", "4 minutes"),
        await start("until", "15 days"),
        await start("until", "-1 hours"),
      ].map((a) => a.reason),
      Array(4).fill("bad_time"),
    );
    for (const ahead of ["5 minutes", "14 days"]) {
      await part(async () => {
        const { ok, vote_id } = await start("until", ahead);
        check(
          `${ahead} ahead is taken, and a vote still open is closed before it is ended`,
          [ok, await end(vote_id), (await statuses(vote_id))[0]],
          [true, { ok: false, reason: "still_open" }, "open"],
        );
      });
    }
    await part(async () => {
      await db.query(
        `update rush_candidates set stage = 'met' where id = any ($1)`,
        [READY],
      );
      check(
        "with nobody Bid ready there is nothing to start",
        [await start("room"), await start("until", "1 day")],
        Array(2).fill({ ok: false, reason: "nobody_ready" }),
      );
    });
    await part(async () => {
      await rules({ voters: 0 });
      check(
        "a name nobody could vote on refuses the start, and leaves nothing behind",
        [
          await start("room"),
          await start("until", "1 day"),
          await value(`select count(*)::int from rush_bid_votes`),
        ],
        [
          { ok: false, reason: "no_voters" },
          { ok: false, reason: "no_voters" },
          0,
        ],
      );
    });

    // ── Who votes ─────────────────────────────────────────────────────────
    const electorate = async () =>
      (
        await rows(`select rush_bid_vote_members($1) as u order by 1`, [CH])
      ).map((r) => r.u);
    await part(async () => {
      check("the picked role's members vote", await electorate(), [
        person(1),
        person(2),
        person(3),
      ]);
      await db.query(
        `update rush_settings set vote_role_ids = $2 where chapter_id = $1`,
        [CH, [ROLE[2], ROLE[3], OTHER_ROLE]],
      );
      check(
        "with several roles each person counts once, and another chapter's role finds nobody",
        await electorate(),
        [person(1), person(2), person(3)],
      );
      await rules({ voters: null });
      check(
        "unset, it is Actives, which nobody holds here",
        await electorate(),
        [],
      );
      await db.query(
        `update members set role_ids = array[upper($2::text)] where user_id = $1`,
        [person(7), ACTIVES],
      );
      check(
        "Actives is found by its key, and a held id in capitals still counts",
        await electorate(),
        [person(7)],
      );
      await db.query(`delete from rush_settings where chapter_id = $1`, [CH]);
      const { vote_id } = await start("room");
      const [first] = await names(vote_id);
      check(
        "a chapter with no settings row votes under the columns' defaults",
        [
          first.eligible,
          first.quorum_needed,
          first.pass_percent,
          first.can_abstain,
          first.names_seen_by,
        ],
        [1, 1, 67, true, "nobody"],
      );
      check(
        "those defaults are the columns' own",
        await rows(
          `insert into rush_settings (chapter_id) values ($1)
           returning vote_role_ids, vote_quorum_percent, vote_pass_percent, vote_can_abstain, vote_names_seen_by`,
          [CH],
        ),
        [
          {
            vote_role_ids: null,
            vote_quorum_percent: 50,
            vote_pass_percent: 67,
            vote_can_abstain: true,
            vote_names_seen_by: "nobody",
          },
        ],
      );
    });

    // ── Counting ──────────────────────────────────────────────────────────
    // [case, electorate, quorum %, pass %, ballots, quorum needed, outcome].
    const COUNTS = [
      ["47 at 50% need 24", 47, 50, 67, { yes: 24 }, 24, "passed"],
      ["23 of 47 are too few", 47, 50, 67, { yes: 23 }, 24, "too_few"],
      [
        "abstains count to quorum",
        47,
        50,
        67,
        { yes: 2, no: 1, abstain: 21 },
        24,
        "passed",
      ],
      ["2 of 3 is two thirds", 3, 50, 67, { yes: 2, no: 1 }, 2, "passed"],
      ["16 of 24 is two thirds", 47, 50, 67, { yes: 16, no: 8 }, 24, "passed"],
      ["15 of 24 is not", 47, 50, 67, { yes: 15, no: 9 }, 24, "not_passed"],
      [
        "38 of 51 is under 75%",
        51,
        50,
        75,
        { yes: 38, no: 13 },
        26,
        "not_passed",
      ],
      ["39 of 51 is over 75%", 51, 50, 75, { yes: 39, no: 12 }, 26, "passed"],
      ["3 of 4 is 75% exactly", 47, 1, 75, { yes: 3, no: 1 }, 1, "passed"],
      ["a tie at 50% fails", 3, 50, 50, { yes: 1, no: 1 }, 2, "not_passed"],
      ["2 of 3 passes at 50%", 3, 50, 50, { yes: 2, no: 1 }, 2, "passed"],
      ["one no fails at 100%", 3, 50, 100, { yes: 2, no: 1 }, 2, "not_passed"],
      [
        "an abstain doesn't at 100%",
        3,
        50,
        100,
        { yes: 2, abstain: 1 },
        2,
        "passed",
      ],
      ["everyone abstained at 50%", 3, 50, 50, { abstain: 3 }, 2, "not_passed"],
      ["everyone abstained at 67%", 3, 50, 67, { abstain: 3 }, 2, "not_passed"],
      ["everyone abstained at 75%", 3, 50, 75, { abstain: 3 }, 2, "not_passed"],
      ["everyone said no", 3, 50, 50, { no: 3 }, 2, "not_passed"],
      ["one voter, yes", 1, 50, 67, { yes: 1 }, 1, "passed"],
      ["one voter, silent", 1, 1, 67, {}, 1, "too_few"],
      ["100% needs all 47", 47, 100, 67, { yes: 46 }, 47, "too_few"],
    ];
    for (const [name, voters, quorum, pass, ballots, need, outcome] of COUNTS) {
      await part(async () => {
        await rules({ voters, quorum, pass });
        const { vote_id } = await start("room");
        const [first] = await names(vote_id);
        await answers(first.id, voters, ballots);
        const closed = await close(vote_id, first.id);
        const [after] = await names(vote_id);
        check(
          `count: ${name}`,
          [after.eligible, after.quorum_needed, closed.reason ?? after.result],
          [voters, need, outcome],
        );
        if (outcome === "too_few") return;
        check(
          `count: ${name}, and the totals are kept`,
          [after.yes_count, after.no_count, after.abstain_count],
          [ballots.yes ?? 0, ballots.no ?? 0, ballots.abstain ?? 0],
        );
      });
    }

    // ── Ballots ───────────────────────────────────────────────────────────
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana, ben] = await names(vote_id);
      const first = await signalled(() => cast(ana.id, person(2), "yes"));
      check(
        "a new ballot answers how many have voted, and signals only that, to the vote alone",
        [first.answer, first.sent],
        [
          { ok: true, voted: 1, mode: "room" },
          [
            {
              payload: { name_id: ana.id, round: 1, voted: 1 },
              event: "count",
              topic: `bid-vote-count:${vote_id}`,
              private: true,
            },
          ],
        ],
      );
      const changed = await signalled(() => cast(ana.id, person(2), "no"));
      check(
        "a changed answer replaces the ballot and signals nothing",
        [
          changed.answer,
          changed.sent,
          await rows(`select user_id, answer from rush_bid_vote_ballots`),
        ],
        [
          { ok: true, voted: 1, mode: "room" },
          [],
          [{ user_id: person(2), answer: "no" }],
        ],
      );
      check(
        "only the frozen list votes: not a member without the role, or another chapter",
        [
          (await cast(ana.id, person(4), "yes")).reason,
          (await cast(ana.id, OUTSIDER, "yes")).reason,
          (await cast(ana.id, person(2), "yes", OTHER)).reason,
        ],
        ["not_a_voter", "not_a_voter", "not_found"],
      );
      check(
        "a name that hasn't opened takes no ballot",
        (await cast(ben.id, person(2), "yes")).reason,
        "closed",
      );
      const unknown = await refusal(
        `select cast_rush_bid_vote($1, $2, $3, 'hmm-secret')`,
        [CH, ana.id, person(2)],
      );
      check(
        "an answer that isn't one is refused without repeating it",
        [unknown?.includes("unknown bid vote answer"), /hmm/.test(unknown)],
        [true, false],
      );
      check(
        "the table takes a ballot only from someone on the list",
        /rush_bid_vote_ballots_voter_fkey/.test(
          await refusal(
            `insert into rush_bid_vote_ballots (name_id, user_id, answer) values ($1, $2, 'yes')`,
            [ana.id, person(4)],
          ),
        ),
        true,
      );
      const reading = async (user) =>
        (
          await rows(`select * from rush_bid_vote_names_for($1, $2, $3)`, [
            CH,
            vote_id,
            user,
          ])
        ).map((r) => [r.name_id, r.voted, r.is_voter, r.answer]);
      check(
        "a person reads the turnout, whether they are on the list and their own answer",
        [
          await reading(person(2)),
          (await reading(person(3)))[0],
          (await reading(person(4)))[0],
        ],
        [
          [
            [ana.id, 1, true, "no"],
            [ben.id, 0, false, null],
            [(await names(vote_id))[2].id, 0, false, null],
          ],
          [ana.id, 1, true, null],
          [ana.id, 1, false, null],
        ],
      );
    });
    await part(async () => {
      await rules({ abstain: false });
      const { vote_id } = await start("room");
      const [ana] = await names(vote_id);
      check(
        "a chapter that turned abstaining off takes yes and no only",
        [
          (await cast(ana.id, person(2), "abstain")).reason,
          (await cast(ana.id, person(2), "no")).ok,
        ],
        ["no_abstain", true],
      );
    });

    // ── Freezing ──────────────────────────────────────────────────────────
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana, ben] = await names(vote_id);
      const before = ana;
      await rules({
        voters: 47,
        quorum: 100,
        pass: 100,
        abstain: false,
        names: "everyone",
      });
      await db.query(`update members set role_ids = '{}' where user_id = $1`, [
        person(2),
      ]);
      await db.query(
        `delete from members where user_id = $1 and chapter_id = $2`,
        [person(3), CH],
      );
      check(
        "a name that is open keeps its rules and its list, whoever's role or settings change",
        [
          (await names(vote_id))[0],
          (await cast(ana.id, person(2), "abstain")).ok,
          (await cast(ana.id, person(4), "yes")).reason,
        ],
        [before, true, "not_a_voter"],
      );
      await cast(ana.id, person(1), "yes");
      await close(vote_id, ana.id);
      await open(ben.id);
      const after = (await names(vote_id))[1];
      check(
        "the next name opens under today's rules and today's members",
        [
          after.eligible,
          after.quorum_needed,
          after.pass_percent,
          after.can_abstain,
          after.names_seen_by,
        ],
        [45, 45, 100, false, "everyone"],
      );
    });

    // ── In the room ───────────────────────────────────────────────────────
    await part(async () => {
      await rules({ names: "runner" });
      const { vote_id } = await start("room");
      const [ana, ben, cam] = await names(vote_id);
      check(
        "closing short of quorum changes nothing",
        await close(vote_id, ana.id),
        {
          ok: false,
          reason: "too_few",
        },
      );
      check(
        "one name is open at a time, and opening it again leaves it be",
        [(await open(ben.id)).reason, await open(ana.id)],
        ["another_open", { ok: true, vote_id }],
      );
      check(
        "a waiting name has nothing to close or skip",
        [(await close(vote_id, ben.id)).reason, (await skip(ben.id)).reason],
        ["not_open", "not_open"],
      );
      await answers(ana.id, 3, { yes: 2 });
      const closing = await signalled(() => close(null, ana.id));
      check(
        "closing a name settles it, by the name alone, and signals the change",
        [closing.answer, closing.sent.map((s) => [s.event, s.payload])],
        [
          { ok: true, vote_id, settled: 1, short: 0, ended: false },
          [["change", {}]],
        ],
      );
      const again = await signalled(() => close(vote_id, ana.id));
      check(
        "closing it twice is one close",
        [again.answer, again.sent],
        [{ ok: true, vote_id, settled: 0, short: 0, ended: false }, []],
      );
      check(
        "a closed name takes no more ballots, and the next opens only when it is opened",
        [(await cast(ana.id, person(2), "no")).reason, await statuses(vote_id)],
        ["closed", ["closed", "waiting", "waiting"]],
      );

      await open(ben.id);
      await answers(ben.id, 3, { no: 1 });
      check(
        "skipping leaves the name without a result or ballots, and opens the next",
        [
          await skip(ben.id),
          await statuses(vote_id),
          (await names(vote_id))[1].ballots,
        ],
        [
          { ok: true, vote_id, opened: cam.id },
          ["closed", "skipped", "open"],
          0,
        ],
      );
      check(
        "with no name waiting after it a skip opens none, and skipping twice is one skip",
        [await skip(cam.id), await skip(cam.id)],
        Array(2).fill({ ok: true, vote_id, opened: null }),
      );
      await open(ben.id);
      check(
        "a skipped name opens again, as a new round",
        [(await names(vote_id))[1].status, (await names(vote_id))[1].round],
        ["open", 2],
      );
      check(
        "a vote again while another name is open is refused",
        (await open(ana.id)).reason,
        "another_open",
      );
      await skip(ben.id);

      await rules({ voters: 47 });
      const kept = (await names(vote_id))[0];
      await rules({ voters: 0 });
      check(
        "a vote again nobody could vote in keeps the result it had",
        [(await open(ana.id)).reason, (await names(vote_id))[0]],
        ["no_voters", kept],
      );
      await rules({ voters: 47 });
      await open(ana.id);
      const [reopened] = await names(vote_id);
      check(
        "a vote again is a new round: today's list, no ballots and no result",
        [
          reopened.status,
          reopened.round,
          reopened.eligible,
          reopened.ballots,
          reopened.result,
          reopened.yes_count,
          reopened.closed_at,
        ],
        ["open", 2, 47, 0, null, null, null],
      );

      const ending = await signalled(() => end(vote_id));
      check(
        "ending the vote ends what is unsettled, without a result",
        [
          ending.answer,
          ending.sent.length,
          await voteStatus(vote_id),
          await statuses(vote_id),
        ],
        [{ ok: true, vote_id }, 1, "ended", ["ended", "ended", "ended"]],
      );
      check(
        "an ended vote stays ended",
        [
          await end(vote_id),
          (await open(ana.id)).reason,
          (await skip(ana.id)).reason,
          (await close(vote_id, ana.id)).reason,
          (await cast(ana.id, person(2), "yes")).reason,
        ],
        [{ ok: true, vote_id }, "ended", "ended", "ended", "closed"],
      );
      check("the chapter can start another", (await start("room")).ok, true);
    });
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana, ben, cam] = await names(vote_id);
      await skip(ana.id);
      await skip(ben.id);
      await db.query(
        `update rush_bid_vote_names set status = 'waiting' where id = $1`,
        [ben.id],
      );
      check(
        "past the last name a skip goes back to the first still waiting",
        (await skip(cam.id)).opened,
        ben.id,
      );
    });
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana] = await names(vote_id);
      const daily = [
        (await extend(vote_id)).reason,
        (await close(vote_id)).reason,
      ];
      await db.query(
        `update rush_bid_votes set mode = 'until', closes_at = now() + interval '1 day' where id = $1`,
        [vote_id],
      );
      check(
        "what is for the room is not for a day vote, nor the other way",
        [
          ...daily,
          (await skip(ana.id)).reason,
          (await open(ana.id)).reason,
          (await close(vote_id, ana.id)).reason,
        ],
        Array(5).fill("wrong_mode"),
      );
      check(
        "another chapter finds none of it",
        await value(
          `select array[
             open_rush_bid_vote_name($1, $2) ->> 'reason', skip_rush_bid_vote_name($1, $2) ->> 'reason',
             close_rush_bid_vote($1, $3, null) ->> 'reason', close_rush_bid_vote($1, null, $2) ->> 'reason',
             extend_rush_bid_vote($1, $3) ->> 'reason', end_rush_bid_vote($1, $3) ->> 'reason',
             (select count(*)::text from rush_bid_vote_names_for($1, $3, $4))]`,
          [OTHER, ana.id, vote_id, person(2)],
        ),
        [...Array(6).fill("not_found"), "0"],
      );
    });

    // ── Open until a time ─────────────────────────────────────────────────
    const past = (vote, ago) =>
      db.query(
        `update rush_bid_votes
            set closes_at = case when mode = 'until' then now() - $2::text::interval end,
                started_at = now() - $2::text::interval
          where id = $1`,
        [vote, ago],
      );
    await part(async () => {
      const { vote_id } = await start("until", "1 day");
      const [ana, ben, cam] = await names(vote_id);
      await answers(ana.id, 3, { yes: 2 });
      await answers(ben.id, 3, { no: 1 });
      check("nothing is due before its time", await settleDue(CH), []);
      const early = await signalled(() => close(vote_id));
      check(
        "closing a day vote early settles the names with quorum and marks the rest too few",
        [early.answer, early.sent.length, await statuses(vote_id)],
        [
          { ok: true, vote_id, settled: 1, short: 2, ended: false },
          1,
          ["closed", "too_few", "too_few"],
        ],
      );
      check(
        "too few keeps the ballots, and stores no split",
        (await names(vote_id))
          .slice(1)
          .map((n) => [n.ballots, n.yes_count, n.no_count, n.result]),
        [
          [1, null, null, null],
          [0, null, null, null],
        ],
      );
      check(
        "a short name takes no ballot until it is kept open",
        (await cast(cam.id, person(2), "yes")).reason,
        "closed",
      );
      const before = await value(
        `select closes_at from rush_bid_votes where id = $1`,
        [vote_id],
      );
      const kept = await signalled(() => extend(vote_id));
      const [, benOpen] = await names(vote_id);
      check(
        "keeping them open adds a day, with the same voters, rules, round and ballots",
        [
          kept.answer.ok,
          kept.answer.reopened,
          new Date(kept.answer.closes_at) - before,
          kept.sent.length,
          await statuses(vote_id),
          { ...benOpen, status: ben.status, ballots: 0 },
          benOpen.ballots,
        ],
        [true, 2, 86_400_000, 1, ["closed", "open", "open"], ben, 1],
      );
      check(
        "with nothing short there is nothing to keep open",
        (await extend(vote_id)).reason,
        "nothing_short",
      );
      await answers(cam.id, 3, { yes: 1, no: 1 });
      await past(vote_id, "10 days");
      check(
        "a ballot past the closing time is refused before anything has closed the vote",
        (await cast(ben.id, person(2), "yes")).reason,
        "closed",
      );
      const due = await signalled(() => settleDue());
      check(
        "the sweep closes a vote however late it runs, and says what it did",
        [due.answer, due.sent.length, await statuses(vote_id)],
        [
          [
            {
              mode: "until",
              short: 1,
              settled: 1,
              vote_id,
              chapter_id: CH,
              started_by: RUNNER,
            },
          ],
          1,
          ["closed", "too_few", "closed"],
        ],
      );
      check(
        "a vote waiting on its runner is not due again",
        await settleDue(),
        [],
      );
      await db.query(
        `update rush_bid_votes set closes_at = now() - interval '3 days' where id = $1`,
        [vote_id],
      );
      check(
        "a day more counts from now when the time has passed",
        await value(
          `select (extend_rush_bid_vote($1, $2) ->> 'closes_at')::timestamptz = now() + interval '1 day'`,
          [CH, vote_id],
        ),
        true,
      );
      await close(vote_id);
      check(
        "a day vote ended with short names leaves them without a result, and settled ones stand",
        [
          await end(vote_id),
          await voteStatus(vote_id),
          (await names(vote_id)).map((n) => [n.status, n.result, n.ballots]),
        ],
        [
          { ok: true, vote_id },
          "ended",
          [
            ["closed", "passed", 0],
            ["ended", null, 0],
            ["closed", "not_passed", 0],
          ],
        ],
      );
    });
    await part(async () => {
      const { vote_id } = await start("until", "1 day");
      for (const name of await names(vote_id))
        await answers(name.id, 3, { yes: 2 });
      check(
        "a day vote with nothing short ends by itself",
        [await close(vote_id), await voteStatus(vote_id)],
        [{ ok: true, vote_id, settled: 3, short: 0, ended: true }, "ended"],
      );
      check("closing it twice is one close", await close(vote_id), {
        ok: true,
        vote_id,
        settled: 0,
        short: 0,
        ended: false,
      });
    });
    await part(async () => {
      const { vote_id } = await start("until", "1 day");
      await db.query(
        `update rush_candidates set closed_reason = 'not_eligible' where id = any ($1)`,
        [READY],
      );
      check(
        "a day vote whose every name is gone waits for its runner or its time",
        [await voteStatus(vote_id), await settleDue(CH)],
        ["open", []],
      );
      await past(vote_id, "1 minute");
      check(
        "and its time ends it",
        [
          (await settleDue(CH)).map((v) => [v.settled, v.short]),
          await voteStatus(vote_id),
        ],
        [[[0, 0]], "ended"],
      );
    });
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana] = await names(vote_id);
      await answers(ana.id, 3, { yes: 2 });
      await past(vote_id, "11 hours 59 minutes");
      const early = [await settleDue(CH), await settleDue(OTHER)];
      await past(vote_id, "12 hours");
      check(
        "a room vote ends by itself 12 hours on, and takes no ballot past then",
        [
          early,
          (await cast(ana.id, person(2), "no")).reason,
          await settleDue(OTHER),
          (await settleDue(CH)).map((v) => [v.mode, v.settled, v.short]),
          await voteStatus(vote_id),
          (await names(vote_id)).map((n) => [n.status, n.ballots]),
        ],
        [
          [[], []],
          "closed",
          [],
          [["room", 0, 0]],
          "ended",
          Array(3).fill(["ended", 0]),
        ],
      );
    });

    // ── The secret ballot ─────────────────────────────────────────────────
    await part(async () => {
      const left = {};
      for (const seenBy of ["nobody", "runner", "everyone"]) {
        await part(async () => {
          await rules({ names: seenBy });
          const { vote_id } = await start("room");
          const [ana] = await names(vote_id);
          await answers(ana.id, 3, { yes: 1, no: 1 });
          // The rule is the one the name opened with, not today's.
          await rules({ names: seenBy === "nobody" ? "everyone" : "nobody" });
          await close(vote_id, ana.id);
          const [after] = await names(vote_id);
          left[seenBy] = [
            after.ballots,
            after.voters,
            after.yes_count,
            after.no_count,
          ];
        });
      }
      check(
        "an anonymous name keeps its totals and voter list, and none of its ballots",
        left.nobody,
        [0, 3, 1, 1],
      );
      check(
        "one whose names may be seen keeps them",
        [left.runner, left.everyone],
        Array(2).fill([2, 3, 1, 1]),
      );
    });

    // ── Prospects who are no longer up for a bid ──────────────────────────
    const GONE = {
      "is closed": `update rush_candidates set stage = 'closed', closed_reason = 'chapter_passed' where id = $1`,
      withdraws: `update rush_candidates set stage = 'closed', closed_reason = 'withdrew' where id = $1`,
      "withdraws while closed for another reason": `update rush_candidates set withdrew_at = now() where id = $1`,
      "is given a bid": `update rush_candidates set bid_state = 'extended' where id = $1`,
      joins: `update rush_candidates set bid_state = 'accepted' where id = $1`,
      "is linked to an account": `update rush_candidates set user_id = '${person(9)}' where id = $1`,
    };
    for (const [what, sql] of Object.entries(GONE)) {
      await part(async () => {
        await rules({ names: "everyone" });
        const { vote_id } = await start("until", "1 day");
        const [ana, ben, cam] = await names(vote_id);
        await answers(ana.id, 3, { yes: 2 });
        await answers(ben.id, 3, { yes: 1 });
        await close(vote_id);
        await extend(vote_id);
        await answers(cam.id, 3, { yes: 1 });
        const open = await signalled(() => db.query(sql, [P.ben]));
        await close(vote_id);
        const short = await signalled(() => db.query(sql, [P.cam]));
        const settled = await signalled(() => db.query(sql, [P.ana]));
        check(
          `a prospect who ${what} ends their open or short name without ballots; a result stands`,
          [
            [open, short, settled].map((s) => s.sent.map((x) => x.event)),
            (await names(vote_id)).map((n) => [n.status, n.result, n.ballots]),
          ],
          [
            [["change"], ["change"], []],
            [
              ["closed", "passed", 2],
              ["ended", null, 0],
              ["ended", null, 0],
            ],
          ],
        );
      });
    }
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana, ben, cam] = await names(vote_id);
      await db.query(GONE["is given a bid"], [P.ben]);
      check(
        "a waiting name ends the same way, and a skip passes over it",
        [(await skip(ana.id)).opened, await statuses(vote_id)],
        [cam.id, ["skipped", "ended", "open"]],
      );
      await skip(cam.id);
      await db.query(GONE["is closed"], [P.ana]);
      check(
        "nobody opens a name whose prospect is gone",
        [(await open(ana.id)).reason, (await open(ben.id)).reason],
        ["prospect_closed", "prospect_closed"],
      );
      await db.query(
        `update rush_candidates set bid_state = 'none' where id = $1`,
        [P.ben],
      );
      check(
        "a name that ended stays so when its prospect is back",
        (await open(ben.id)).reason,
        "ended",
      );
    });
    await part(async () => {
      const { vote_id } = await start("room");
      const [ana] = await names(vote_id);
      await answers(ana.id, 3, { yes: 2 });
      const moved = await signalled(() =>
        db.query(
          `update rush_candidates set stage = 'met', bid_state = 'declined' where id = $1`,
          [P.ana],
        ),
      );
      check(
        "moving a prospect to another stage changes no vote, and no vote changes a prospect",
        [
          moved.sent,
          (await names(vote_id))[0].status,
          await close(vote_id, ana.id),
          await rows(
            `select stage, bid_state, closed_reason from rush_candidates where id = $1`,
            [P.ana],
          ),
        ],
        [
          [],
          "open",
          { ok: true, vote_id, settled: 1, short: 0, ended: false },
          [{ stage: "met", bid_state: "declined", closed_reason: null }],
        ],
      );
    });

    // ── A vote held outside Frapp ─────────────────────────────────────────
    await part(async () => {
      const entered = await signalled(() =>
        record([
          { candidate_id: P.cam, passed: false },
          { candidate_id: P.ana, passed: true },
        ]),
      );
      const { vote_id } = entered.answer;
      check(
        "results entered are an ended vote in the board's order, with no counts, rules or voters",
        [
          entered.answer.ok,
          entered.sent.length,
          await rows(
            `select mode, status, started_by from rush_bid_votes where id = $1`,
            [vote_id],
          ),
          (await names(vote_id)).map((n) => [
            n.candidate_id,
            n.position,
            n.status,
            n.result,
            n.closed_at !== null,
            n.voters,
            n.yes_count ?? n.eligible ?? n.quorum_needed ?? n.names_seen_by,
          ]),
        ],
        [
          true,
          1,
          [{ mode: "outside", status: "ended", started_by: RUNNER }],
          [
            [P.ana, 1, "closed", "passed", true, 0, null],
            [P.cam, 2, "closed", "not_passed", true, 0, null],
          ],
        ],
      );
      check(
        "a prospect who isn't Bid ready gets none, and nothing is kept",
        [
          await record([
            { candidate_id: P.ana, passed: true },
            { candidate_id: id(4, 11), passed: true },
          ]),
          await value(`select count(*)::int from rush_bid_votes`),
        ],
        [{ ok: false, reason: "not_ready" }, 1],
      );
      check(
        "nor does one in the stage who has an account",
        await record([{ candidate_id: LINKED, passed: true }]),
        { ok: false, reason: "not_ready" },
      );
      const malformed = [];
      for (const picked of [
        [],
        [{ candidate_id: P.ana }],
        [{ passed: true }],
        [
          { candidate_id: P.ana, passed: true },
          { candidate_id: P.ana, passed: false },
        ],
      ]) {
        malformed.push(
          /1 to 100/.test(
            await refusal(
              `select record_rush_bid_vote_results($1, $2, $3::jsonb)`,
              [CH, RUNNER, JSON.stringify(picked)],
            ),
          ),
        );
      }
      check(
        "no results, one without an answer or a prospect, and one twice are refused",
        malformed,
        Array(4).fill(true),
      );
      const running = await start("room");
      check(
        "none is entered while a vote runs",
        await record([{ candidate_id: P.ana, passed: true }]),
        {
          ok: false,
          reason: "already_running",
          vote_id: running.vote_id,
        },
      );
    });

    // ── The same person twice ─────────────────────────────────────────────
    await part(async () => {
      // Ben came in on the form, and Cam was added by hand: one person.
      await db.exec(`
        update rush_candidates set origin = 'pnm' where id = '${P.ben}';
        insert into chapter_interest_forms (id, chapter_id, slug) values ('${FORM}', '${CH}', 'bidvotetier');
        insert into interest_form_submissions
          (form_id, chapter_id, candidate_id, link_candidate_id, email, first_name, last_name, consent_version, consent_boxes)
        values ('${FORM}', '${CH}', '${P.ben}', '${P.cam}', 'ben@example.com', 'Ben', 'Cam', 'v1', '{agree_18}');
      `);
      const link = () =>
        value(`select link_interest_form_namesake($1, $2)`, [CH, P.ben]);
      const kept = async (act) => {
        let left;
        await part(async () => {
          await act();
          left = await link();
          left = [
            left.ok,
            await rows(
              `select v.mode, n.result from rush_bid_vote_names n join rush_bid_votes v on v.id = n.vote_id
                where n.candidate_id = $1 order by v.mode, n.result`,
              [P.cam],
            ),
          ];
        });
        return left;
      };
      check(
        "linking moves a result to the prospect that stays",
        await kept(() => record([{ candidate_id: P.ben, passed: true }])),
        [true, [{ mode: "outside", result: "passed" }]],
      );
      check(
        "of two results in one vote the hand-added prospect's stays",
        await kept(() =>
          record([
            { candidate_id: P.ben, passed: true },
            { candidate_id: P.cam, passed: false },
          ]),
        ),
        [true, [{ mode: "outside", result: "not_passed" }]],
      );
      check(
        "a result beats a name that ended without one",
        await kept(async () => {
          const { vote_id } = await start("room");
          const [ana, ben] = await names(vote_id);
          await skip(ana.id);
          await answers(ben.id, 3, { yes: 3 });
          await close(vote_id, ben.id);
          await end(vote_id);
        }),
        [true, [{ mode: "room", result: "passed" }]],
      );

      const { vote_id } = await start("room");
      const [ana, ben, cam] = await names(vote_id);
      const refused = [(await link()).reason];
      await skip(ana.id);
      await answers(ben.id, 3, { yes: 3 });
      await close(vote_id, ben.id);
      refused.push((await link()).reason);
      await open(cam.id);
      await skip(cam.id);
      refused.push((await link()).reason);
      check(
        "linking is refused while either prospect is waiting, open or skipped in a running vote",
        refused,
        Array(3).fill("vote_running"),
      );
      await end(vote_id);
      check("and not once it has ended", (await link()).ok, true);
    });

    // ── People and roles who leave ────────────────────────────────────────
    await part(async () => {
      const { vote_id } = await value(
        `select start_rush_bid_vote($1, $2, 'room')`,
        [CH, OUTSIDER],
      );
      await db.query(`delete from users where id = $1`, [OUTSIDER]);
      check(
        "a vote outlives whoever started it",
        await rows(
          `select status, started_by from rush_bid_votes where id = $1`,
          [vote_id],
        ),
        [{ status: "open", started_by: null }],
      );
    });
    await part(async () => {
      await rules({ names: "everyone" });
      const { vote_id } = await start("until", "1 day");
      const [ana, ben] = await names(vote_id);
      await answers(ana.id, 3, { yes: 2 });
      await answers(ben.id, 3, { yes: 1, no: 1 });
      await close(vote_id);
      await extend(vote_id);
      await db.query(`select anonymize_user($1)`, [person(3)]);
      check(
        "a deleted account leaves no ballot or place on a list; the totals and the frozen size stay",
        [
          await value(
            `select (select count(*) from rush_bid_vote_ballots where user_id = $1)
                  + (select count(*) from rush_bid_vote_voters where user_id = $1)`,
            [person(3)],
          ),
          (await names(vote_id))
            .slice(0, 2)
            .map((n) => [n.eligible, n.voters, n.ballots, n.yes_count]),
        ],
        [
          0,
          [
            [3, 2, 1, 2],
            [3, 2, 1, 1],
          ],
        ],
      );
    });
    await part(async () => {
      await db.query(
        `update rush_settings set vote_role_ids = $2 where chapter_id = $1`,
        [CH, [EMPTY_ROLE, ROLE[3]]],
      );
      const voteRoles = () =>
        value(`select vote_role_ids from rush_settings where chapter_id = $1`, [
          CH,
        ]);
      await db.query(`select delete_role($1, $2)`, [CH, EMPTY_ROLE]);
      const one = await voteRoles();
      await db.query(`select delete_role($1, $2)`, [CH, ROLE[3]]);
      check(
        "a deleted role leaves who votes, and the last one leaves Actives",
        [one, await voteRoles()],
        [[ROLE[3]], null],
      );
      const outside = [];
      for (const set of [
        "vote_role_ids = '{}'",
        "vote_quorum_percent = 0",
        "vote_quorum_percent = 101",
        "vote_pass_percent = 49",
        "vote_pass_percent = 101",
        "vote_names_seen_by = 'someone'",
      ]) {
        outside.push(
          /check constraint/.test(
            await refusal(
              `update rush_settings set ${set} where chapter_id = $1`,
              [CH],
            ),
          ),
        );
      }
      check(
        "the settings hold each rule to its range",
        outside,
        Array(6).fill(true),
      );
    });

    // ── Who hears how many have voted ─────────────────────────────────────
    /** The people of `asked` who may join a vote's count topic. */
    const hears = async (vote, asked) => {
      const heard = [];
      for (const [who, user] of Object.entries(asked)) {
        const subject = await value(
          `select supabase_auth_id from users where id = $1`,
          [user],
        );
        await db.exec(
          `create or replace function auth.uid() returns uuid language sql as $$ select ${subject ? `'${subject}'` : "null"}::uuid $$;`,
        );
        if (await value(`select realtime_can_read_bid_vote_scope($1)`, [vote]))
          heard.push(who);
      }
      return heard;
    };
    await part(async () => {
      const [RUNS, STARS] = [id(2, 110), id(2, 111)];
      await db.query(
        `insert into roles (id, chapter_id, name, permissions) values
           ($1, $3, 'Runs votes', '{members:view,rush:run_vote}'),
           ($2, $3, 'Everything else in recruitment', '{members:view,rush:view,rush:view_results,rush:vote,rush:bid,rush:manage}')`,
        [RUNS, STARS, CH],
      );
      const hold = (user, ...held) =>
        db.query(`update members set role_ids = $2 where user_id = $1`, [
          user,
          held,
        ]);
      await db.query(
        `update roles set permissions = '{*}' where id = $1 and chapter_id = $2`,
        [ROLE[51], CH],
      );
      const { vote_id } = await start("room");
      await hold(person(4), STARS);
      await hold(person(5), RUNS);
      await hold(person(6), RUNS.toUpperCase());
      await hold(person(7), OTHER_ROLE);
      await hold(person(8));
      // A voter keeps their place after losing the role.
      await hold(person(1));
      const everyone = {
        voter: person(1),
        reader: person(4),
        runner: person(5),
        "runner in capitals": person(6),
        "another chapter's role": person(7),
        "no role": person(8),
        president: RUNNER,
        "another chapter's president": OUTSIDER,
        "signed out": null,
      };
      check(
        "a vote's count is for its voters and whoever runs votes, and no other member",
        await hears(vote_id, everyone),
        ["voter", "runner", "runner in capitals", "president"],
      );
      check(
        "a count of a vote that isn't there is for nobody",
        await hears(id(9, 9), everyone),
        [],
      );
    });
    await part(async () => {
      const { vote_id } = await start("until", "1 day");
      const [, ben, cam] = await names(vote_id);
      await db.query(
        `delete from rush_bid_vote_voters
          where name_id <> $1 and user_id = $2 or name_id = any ($3) and user_id = $4`,
        [cam.id, person(3), [ben.id, cam.id], person(2)],
      );
      await db.query(`delete from members where user_id = $1`, [person(2)]);
      check(
        "one of the vote's lists is enough, and someone who left the chapter hears nothing",
        await hears(vote_id, { "on one list": person(3), left: person(2) }),
        ["on one list"],
      );
    });

    // ── Safety ────────────────────────────────────────────────────────────
    const TABLES = [
      "rush_bid_vote_ballots",
      "rush_bid_vote_names",
      "rush_bid_vote_voters",
      "rush_bid_votes",
    ];
    check(
      "no client reaches the tables: RLS on, no policy, no grant, no publication",
      await rows(
        `select c.relname as name, c.relrowsecurity as rls,
                (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
                (select count(*)::int from pg_publication_tables t where t.schemaname = 'public' and t.tablename = c.relname) as published,
                has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                  or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete') as granted
           from pg_class c
          where c.relnamespace = 'public'::regnamespace and c.relname = any ($1)
          order by 1`,
        [TABLES],
      ),
      TABLES.map((name) => ({
        name,
        rls: true,
        policies: 0,
        published: 0,
        granted: false,
      })),
    );
    check(
      "a ballot is stored with no time beside it",
      (
        await rows(
          `select column_name from information_schema.columns
            where table_schema = 'public' and table_name = 'rush_bid_vote_ballots' order by 1`,
        )
      ).map((r) => r.column_name),
      ["answer", "name_id", "user_id"],
    );
    const callable = async (role) =>
      (
        await rows(
          `select p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and (p.proname like '%rush\\_bid\\_vote%'
                   or p.proname in ('rush_bid_ready_candidates', 'rush_candidate_up_for_bid'))
              and has_function_privilege($1, p.oid, 'execute')
            order by 1`,
          [role],
        )
      ).map((r) => r.proname);
    // `realtime_can_read_bid_vote_scope`, which a client may call because the
    // policy does, is `security-definer-search-path.mjs`'s to hold.
    check(
      "a client may call none of the vote's functions, and the API only the ones meant for it",
      [
        await callable("anon"),
        await callable("authenticated"),
        await callable("service_role"),
      ],
      [
        [],
        [],
        [
          "cast_rush_bid_vote",
          "close_rush_bid_vote",
          "end_rush_bid_vote",
          "extend_rush_bid_vote",
          "open_rush_bid_vote_name",
          "record_rush_bid_vote_results",
          "rush_bid_vote_members",
          "rush_bid_vote_names_for",
          "settle_due_rush_bid_votes",
          "skip_rush_bid_vote_name",
          "start_rush_bid_vote",
        ],
      ],
    );
    const body = (fn) =>
      value(
        `select regexp_replace(prosrc, '\\s+', ' ', 'g') from pg_proc where proname = $1`,
        [fn],
      );
    check(
      "a ballot holds its name's row, a close waits for it, a sweep never waits on another, and a chapter's read does",
      [
        /from public\.rush_bid_vote_names where id = p_name_id and chapter_id = p_chapter_id for update/.test(
          await body("cast_rush_bid_vote"),
        ),
        /from public\.rush_bid_vote_names where id = p_name_id for update/.test(
          await body("rush_bid_vote_settle_name"),
        ),
        /for update skip locked/.test(await body("settle_due_rush_bid_votes")),
        /if p_chapter_id is not null then perform 1 .*? for update; end if;/.test(
          await body("settle_due_rush_bid_votes"),
        ),
      ],
      [true, true, true, true],
    );
    await part(async () => {
      await db.exec(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
        returns void language plpgsql as $$ begin raise exception 'realtime is down'; end $$;`);
      const { vote_id } = await start("room");
      const [ana] = await names(vote_id);
      const down = (await cast(ana.id, person(2), "yes")).ok;
      await db.exec(
        `drop function realtime.send(jsonb, text, text, boolean); drop schema realtime cascade;`,
      );
      check(
        "a signal that can't be sent never fails the vote, nor does a database with none",
        [down, (await cast(ana.id, person(3), "yes")).ok],
        [true, true],
      );
    });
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
