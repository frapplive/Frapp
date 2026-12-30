import { db, miss } from "../harness.mjs";
import { at, call, callable, check, one, q, rows, schoolOf, undone } from "../school-people.mjs";

// ─── Functional: a group with people from several chapters ──────────────────
// (groups_between_chapters.sql)
//
// `spec/behavior/chat/between-chapters.md` § Groups, on the functions the API,
// the read policies and the triggers call:
//
//   - that nothing the others can read, press or be told differs by whether
//     someone in it had blocked whoever started it. It comes first, and a new
//     read that anyone in a group can make belongs in `everythingSeenBy`;
//   - that the person who blocked them reads nothing of it, ever;
//   - who can be in one, and how it is refused;
//   - the first words, the three texts, and what a second start answers;
//   - naming, leaving, and leaving the chapter;
//   - who may call what.
console.log("\n=== Functional: groups between chapters ===");

const id = (end) => `c9344000-0000-4000-8000-${String(end).padStart(12, "0")}`;

try {
  await db.exec("begin");
  await db.exec(`
    create schema if not exists realtime;
    create table realtime.sent (event text, topic text);
    create or replace function realtime.send(
      payload jsonb, event text, topic text, private boolean default true
    ) returns void language sql as $$ insert into realtime.sent values (event, topic) $$;
    create or replace function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('t.uid', true), '')::uuid
    $$;
  `);

  // ── The school ────────────────────────────────────────────────────────────

  const { next, school, link, vouch, chapter, council, give, join, leave, ring, person, stop } = schoolOf(id);
  const TECH = await school("Test Tech", "TT");
  const OTHER = await school("Other State", "OS");
  const [A, B, D] = [
    await chapter("Alpha", TECH),
    await chapter("Beta", TECH),
    await chapter("Delta", TECH),
  ];
  const UNCHECKED = await chapter("Upsilon", TECH, false);
  const FAR = await chapter("Far", OTHER);
  const COUNCIL = await council("IFC", TECH);

  // Ann starts them. Pat is in her chapter and lets people find him.
  const ann = await person("Ann Reyes", A, "Exec board", "Member");
  const pat = await person("Pat Moss", A, "Member");
  const lee = await person("Lee Dunn", A, "Member");
  const bo = await person("Bo Li", B, "Exec board", "Member");
  const cam = await person("Cam Ortiz", B, "Exec board", "Member");
  const sue = await person("Sue Park", B, "Secretary", "Member");
  const dee = await person("Dee Hart", D, "Exec board", "Member");
  const kim = await person("Kim Ode", COUNCIL, "Delegate");
  const jo = await person("Jo Finch", COUNCIL, "Delegate");
  const far = await person("Fay Bond", FAR, "Exec board", "Member");
  const nobody = { user: null, c: A };
  const PEOPLE = [ann, pat, lee, bo, cam, sue, dee, kim, jo, far];
  const nameOf = Object.fromEntries(PEOPLE.map((who) => [who.user, who.name.split(" ")[0]]));
  const named = (users) => users.map((u) => nameOf[u] ?? u).sort();

  const findable = (who) => q(`select * from set_chat_findable($1, $2, true)`, [who.user, who.c]);
  await findable(pat);
  // Nobody finds Lee, and only Alpha's own list could tell.

  // ── What each person can do ───────────────────────────────────────────────

  const LIMITS = { name: "group-dm-1", most: 19, perDay: 5, hours: 24 };
  const start = (who, people, limits = {}) => {
    const { name, most, perDay, hours } = { ...LIMITS, ...limits };
    return call(
      "start_shared_group",
      who.user,
      who.c,
      people?.map((p) => p.user) ?? null,
      people?.map((p) => p.c) ?? null,
      name,
      most,
      perDay,
      hours,
    );
  };
  /** The refusal, or whether it was made. */
  const started = async (...args) => {
    const r = await start(...args);
    return r.refused ?? r.created;
  };
  const group = async (...args) => (await start(...args)).channel_id;

  // One transaction has one `now()`, so the messages carry times of their own.
  let minute = 0;
  /** Writes: "ok", or the code it was refused with. */
  const say = async (channel, who, more = {}) => {
    minute += 1;
    await db.exec("savepoint said");
    try {
      await q(
        `insert into chat_messages (id, channel_id, sender_id, from_chapter_id, content, kind, metadata, client_message_id, created_at)
         values ($1, $2, $3, $4, 'hi', $5, $6, $7, now() + make_interval(mins => $8))`,
        [
          more.id ?? next(),
          channel,
          who.user,
          who.c,
          more.kind ?? "text",
          more.metadata ?? {},
          more.client ?? null,
          minute,
        ],
      );
      return "ok";
    } catch (e) {
      await db.exec("rollback to savepoint said");
      return e.code;
    }
  };
  const read = (channel, who) =>
    q(`select mark_channel_read($1, $2, $3, now() + interval '30 days')`, [who.c, who.user, channel]);
  const name = (channel, who, words) => call("name_shared_group", channel, who?.c, who?.user, words);
  const exit = (channel, who) => call("leave_shared_group", channel, who?.c, who?.user);
  const list = (who) => rows("shared_groups", who.c, who.user);
  const row = async (channel, who) => (await list(who)).find((r) => r.channel_id === channel) ?? null;
  const everyoneIn = async (channel, who) => named((await row(channel, who)).people.map((p) => p.user_id));
  const seat = async (channel, who) =>
    (await rows("chat_shared_seats", who.user, who.c, [channel]))[0] ?? null;
  const people = (channel, who) => call("shared_conversation_people", channel, who.user);
  const block = (who, blocked) =>
    q(`insert into user_blocks (blocker_user_id, blocked_user_id) values ($1, $2)`, [who.user, blocked.user]);
  const unblock = (who) => q(`delete from user_blocks where blocker_user_id = $1`, [who.user]);
  /** What a signed-in client reads straight from the tables. */
  const wire = async (channel, who) => {
    await q(`select set_config('t.uid', $1, true)`, [who.user]);
    const { topic, presence, words } = await one(
      `select can_read_chat_channel($1) as topic, can_see_chat_presence($1) as presence,
              (select coalesce(json_agg(m.id order by m.created_at), '[]') from chat_messages m
                where m.channel_id = $1 and can_read_chat_message(m.id)) as words`,
      [channel],
    );
    return { topic, presence, words };
  };
  const heard = async (fn) => {
    await q(`delete from realtime.sent`);
    await fn();
    return named(
      (await q(`select distinct topic from realtime.sent where topic like 'inbox:%'`)).map((r) =>
        r.topic.slice("inbox:".length),
      ),
    );
  };

  // ── A block tells nobody ──────────────────────────────────────────────────

  /**
   * Every answer someone in the group can get about it, about anyone in it or
   * about writing to them, and whether each thing they can press goes through.
   */
  const everythingSeenBy = async (channel, who, all) => ({
    listed: await list(who),
    direct: await rows("shared_dms", who.c, who.user),
    seat: await seat(channel, who),
    seats: await rows("chat_shared_seats", who.user, who.c),
    people: await people(channel, who),
    shown: named((await rows("chat_channel_shown_people", channel)).map((r) => r.user_id)),
    left: await call("shared_texts_left", channel, who.user),
    wire: await wire(channel, who),
    cards: await Promise.all(
      all.map((other) => rows("person_between_chapters", who.user, who.c, other.user, other.c)),
    ),
    found: await rows("find_people_between_chapters", who.user, who.c, "cam", null, 20),
    page: await rows("find_people_between_chapters", who.user, who.c, null, B, 500),
    own: named((await rows("shared_group_own_people", who.user, who.c)).map((r) => r.user_id)),
    named: await undone(() => name(channel, who, "Formal")),
    renamed: await undone(async () => {
      await name(channel, who, "Formal");
      return row(channel, who);
    }),
    writes: await undone(() => say(channel, who, { id: id(1) })),
    sendsFile: await undone(() => say(channel, who, { id: id(1), metadata: { attachment_count: 1 } })),
    leaves: await undone(() => exit(channel, who)),
    again: await undone(() =>
      start(
        who,
        all.filter((other) => other.user !== who.user),
      ),
    ),
    another: await undone(() => started(who, [bo, cam])),
    reported: await call(
      "report_shared_person",
      who.user,
      who.c,
      channel,
      cam.user,
      "harassment",
      null,
    ),
  });

  const FOUR = [ann, pat, cam, dee];
  /**
   * The same evening each time, with Cam in it. Answers what Ann, Pat and Dee
   * could see after each step, with every made-up id written as `<id>`.
   */
  const evening = async (cams) =>
    undone(async () => {
      await cams.before?.();
      const channel = await group(ann, [pat, cam, dee]);
      await cams.started?.();
      const steps = [];
      let there = [ann, pat, dee];
      const look = async (step) => {
        const seen = {};
        for (const who of there) seen[nameOf[who.user]] = await everythingSeenBy(channel, who, FOUR);
        steps.push([
          step,
          JSON.stringify(seen).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (uuid) =>
            uuid.startsWith("c9344000") ? uuid : "<id>",
          ),
        ]);
      };
      minute = 0;
      await look("started");
      await say(channel, ann, { id: id(11) });
      await look("the first words");
      await say(channel, dee, { id: id(12) });
      await say(channel, ann, { id: id(13) });
      await say(channel, pat, { id: id(14) });
      await look("answered");
      for (const who of there) await read(channel, who);
      await name(channel, dee, "Spring formal");
      await look("read by the three of them, and named");
      await exit(channel, dee);
      there = [ann, pat];
      await look("one left");
      await exit(channel, pat);
      there = [ann];
      await look("and another, so only the starter is left with them");
      return { steps, cam: await everythingHeld(channel, cam) };
    });
  /** What the person who blocked them has of it. */
  const everythingHeld = async (channel, who) => ({
    listed: await list(who),
    direct: await rows("shared_dms", who.c, who.user),
    seat: await seat(channel, who),
    seats: await rows("chat_shared_seats", who.user, who.c),
    people: await people(channel, who),
    wire: await wire(channel, who),
    from: await call("chat_channel_readable_from", channel, who.user),
    reads: await rows("chat_channel_people", channel, who.user),
    writes: await undone(() => say(channel, who)),
    names: await undone(() => name(channel, who, "Hello")),
    leaves: await undone(() => exit(channel, who)),
    hides: await undone(() => rows("hide_direct_message", channel, who.c, who.user)),
    // What a guess at it would clear or count.
    previous: (await undone(() => call("mark_channel_read", who.c, who.user, channel, new Date(0), true))).previous,
  });
  const NOTHING = {
    listed: [],
    direct: [],
    seat: null,
    seats: [],
    people: null,
    wire: { topic: false, presence: false, words: [] },
    from: null,
    reads: [],
    writes: "FR404",
    names: false,
    leaves: false,
    hides: [],
    previous: null,
  };

  const quiet = await evening({});
  check(
    "someone who never opens it is in it like anyone: this is what a block has to look like",
    [
      quiet.cam.listed.length,
      quiet.cam.people.people.map((p) => p.name),
      JSON.parse(quiet.steps[2][1]).Ann.listed[0].people.map((p) => p.name),
      JSON.parse(quiet.steps[3][1]).Ann.listed[0].latest.read_status,
      JSON.parse(quiet.steps[5][1]).Ann.listed[0].closed,
      JSON.parse(quiet.steps[5][1]).Ann.writes,
    ],
    [
      1,
      ["Ann Reyes", "Cam Ortiz", "Dee Hart", "Pat Moss"],
      ["Cam Ortiz", "Dee Hart", "Pat Moss"],
      null, // Pat said the last thing.
      false,
      "ok",
    ],
  );
  const BLOCKED = {
    "before it was started": { before: () => block(cam, ann) },
    "between the start and the first words": { started: () => block(cam, ann) },
    "in a chapter the two share": {
      before: async () => {
        // Beta's own kind of block, which counts here too.
        await q(
          `insert into chat_member_blocks (chapter_id, blocker_user_id, blocked_user_id) values ($1, $2, $3)`,
          [B, cam.user, ann.user],
        );
      },
    },
  };
  for (const [when, cams] of Object.entries(BLOCKED)) {
    const blocked = await evening(cams);
    for (const [i, [step, seen]] of blocked.steps.entries()) {
      const want = quiet.steps[i][1];
      const from = [...seen].findIndex((c, at) => c !== want[at]);
      check(
        `blocked ${when}, ${step}: the others get the same, byte for byte`,
        seen === want ? "same" : [seen.slice(from - 80, from + 120), want.slice(from - 80, from + 120)],
        "same",
      );
    }
    check(`blocked ${when}: whoever did reads, hears and can press nothing`, blocked.cam, NOTHING);
  }

  await undone(async () => {
    await block(cam, ann);
    const channel = await group(ann, [pat, cam, dee]);
    const signals = [
      await heard(() => say(channel, ann)),
      await heard(() => say(channel, dee)),
      await heard(() => name(channel, dee, "Formal")),
      await heard(() =>
        q(
          `insert into chat_message_actions (message_id, user_id, action_type, payload)
           select id, $2, 'reaction:like', '{}' from chat_messages where channel_id = $1 limit 1`,
          [channel, pat.user],
        ),
      ),
      await heard(() => exit(channel, pat)),
    ];
    check(
      "a message, a reaction, a new name and someone leaving signal the others and never them",
      signals,
      [
        ["Ann", "Dee", "Pat"],
        ["Ann", "Dee", "Pat"],
        ["Ann", "Dee", "Pat"],
        ["Ann", "Dee", "Pat"],
        ["Ann", "Dee", "Pat"],
      ],
    );
    await unblock(cam);
    await say(channel, ann);
    await say(channel, dee);
    check("unblocking doesn't bring it", await everythingHeld(channel, cam), NOTHING);
    check(
      "nor does the starter asking for the same people again, who gets one of its own",
      [await exit(channel, dee), await started(ann, [cam, dee]), await everythingHeld(channel, cam)],
      [true, true, NOTHING],
    );
  });
  await undone(async () => {
    await block(cam, dee);
    await block(dee, pat);
    const channel = await group(ann, [pat, cam, dee]);
    await say(channel, ann, { id: id(21) });
    await say(channel, dee, { id: id(22) });
    await say(channel, pat, { id: id(23) });
    const latest = async (who) => (await row(channel, who)).latest.message_id;
    const unread = async (who) => (await row(channel, who)).unread_count;
    check(
      "a block between two others hides only words: everyone has the group",
      [
        [await latest(ann), await latest(cam), await latest(dee)],
        [await unread(ann), await unread(cam), await unread(dee)],
        [await everyoneIn(channel, cam), await everyoneIn(channel, dee)],
      ],
      [
        [id(23), id(23), id(22)],
        [2, 2, 1],
        [
          ["Ann", "Dee", "Pat"],
          ["Ann", "Cam", "Pat"],
        ],
      ],
    );
  });

  // ── Who can be in one ─────────────────────────────────────────────────────

  const canGroup = async (viewer, who) =>
    (await rows("person_between_chapters", viewer.user, viewer.c, who.user, who.c))[0]?.can_group ?? null;
  const own = async (who) =>
    named((await rows("shared_group_own_people", who.user, who.c)).map((r) => r.user_id));
  const direct = (from, to) => call("start_shared_dm", from.user, from.c, to.user, to.c, 20, 24);

  check(
    "from another chapter, whoever they could write to straight in; from their own, officers and whoever can be found",
    [
      [await canGroup(ann, bo), await canGroup(ann, dee), await canGroup(ann, sue), await canGroup(ann, far)],
      await own(ann),
      await own(pat),
      await own(lee),
      await own(kim),
      await own(nobody),
    ],
    [[true, true, false, null], ["Pat"], ["Ann"], [], ["Jo"], []],
  );
  check(
    "the finder and a chapter's page say the same",
    [
      (await rows("find_people_between_chapters", ann.user, A, "sue", null, 20)).map((r) => [r.reach, r.can_group]),
      (await rows("find_people_between_chapters", ann.user, A, null, B, 500)).map((r) => [r.name, r.can_group]).sort(),
    ],
    [
      [["request", false]],
      [
        ["Bo Li", true],
        ["Cam Ortiz", true],
        ["Sue Park", false],
      ],
    ],
  );

  const OUT = {
    "someone they would have to ask": () => sue,
    "someone at another school": () => far,
    "a new member": () => person("Refused", B, "Exec board", "New Member"),
    "an alum": () => person("Refused", B, "Exec board", "Alumni"),
    "a member nobody finds": () => person("Refused", B, "Member"),
    "someone of theirs with the switch off": () => lee,
    "a new member of theirs": () => person("Refused", A, "Exec board", "New Member"),
    "an alum of theirs": () => person("Refused", A, "Exec board", "Alumni"),
    "an alum of theirs with the switch on": async () => {
      const who = await person("Refused", A, "Member");
      await findable(who);
      await give(who, "Member", "Alumni");
      return who;
    },
    "someone the starter blocked": async () => {
      await block(ann, cam);
      return cam;
    },
    "someone of theirs the starter blocked": async () => {
      await block(ann, pat);
      return pat;
    },
    "someone Frapp stopped": async () => {
      await stop(cam);
      return cam;
    },
    "someone on the stable ring": async () => {
      await ring(cam, "stable");
      return cam;
    },
    "someone of theirs Frapp stopped": async () => {
      await stop(pat);
      return pat;
    },
    "someone of theirs on the stable ring": async () => {
      await ring(pat, "stable");
      return pat;
    },
    "someone in a chapter nobody checked": () => person("Refused", UNCHECKED, "Exec board"),
    "someone named with a chapter they aren't in": () => at(cam, D),
    "someone of another chapter named with the starter's": () => at(cam, A),
    "someone who isn't there": () => ({ user: id(99), c: B }),
    "a chapter that isn't there": () => at(cam, id(98)),
    "nobody": () => ({ user: null, c: B }),
    "someone with no chapter": () => at(cam, null),
  };
  for (const [kind, make] of Object.entries(OUT)) {
    await undone(async () => {
      const who = await make();
      check(
        `${kind} can't be added, and it is the one answer`,
        [await start(ann, [bo, dee, who]), (await one(`select count(*)::int as n from chat_channels where type = 'SHARED_GROUP'`)).n],
        [{ refused: "not_found" }, 0],
      );
    });
  }
  await undone(async () => {
    const phone = (who, token, opens) =>
      q(
        `insert into push_tokens (user_id, token, opens_shared_chats, opens_shared_direct, opens) values ($1, $2, true, true, $3)`,
        [who.user, token, opens],
      );
    const seen = async () => [
      await canGroup(ann, cam),
      (await own(ann)).includes("Pat"),
      await started(ann, [pat, cam], { perDay: 99 }),
    ];
    await phone(cam, "cam-old", ["requests"]);
    await phone(pat, "pat-old", ["requests"]);
    const old = await seen();
    await phone(cam, "cam-new", ["requests", "groups"]);
    const half = await seen();
    await phone(pat, "pat-new", ["groups"]);
    check(
      "someone whose phones all lack the screen can't be added until one has it, on either side",
      [old, half, await seen()],
      [
        [false, false, "not_found"],
        [true, false, "not_found"],
        [true, true, true],
      ],
    );
  });
  await undone(async () => {
    // Started while the two did the same job, which one of them no longer does.
    const dana = await person("Dana Cole", B, "Exec board", "Member");
    const { channel_id: both } = await direct(ann, dana);
    await say(both, ann);
    await give(dana, "Secretary", "Member");
    const first = [await canGroup(ann, dana), await canGroup(dana, ann)];
    await say(both, dana);
    const two = [await canGroup(ann, dana), await canGroup(dana, ann)];
    await give(dana, "Alumni");
    check(
      "someone they'd have to ask can be once both have written to each other, and not as an alum",
      [first, two, await canGroup(ann, dana), await started(ann, [bo, dana])],
      [[false, false], [true, true], false, "not_found"],
    );
  });
  await undone(async () => {
    const asked = await call("send_shared_request", ann.user, A, sue.user, B, "Hello", next(), 20, 24, 10, 30, 3);
    const waiting = [await canGroup(ann, sue), await canGroup(sue, ann)];
    await call("accept_shared_request", sue.user, B, asked.request_id);
    check(
      "a request opens it once it is accepted, and until then only for whoever got it",
      [waiting, await canGroup(ann, sue), await started(ann, [sue, dee])],
      [[false, true], true, true],
    );
  });
  await undone(async () => {
    const mutual = await person("Mia Shaw", B, "Exec board", "Secretary", "Member");
    const met = await group(mutual, [ann, dee, cam]);
    await say(met, mutual);
    await say(met, ann);
    await give(ann, "Social chair", "Member");
    await say(met, cam);
    check(
      "being in one together lets nobody write to anybody",
      [
        await canGroup(ann, cam),
        await call("chat_reach", ann.user, A, cam.user, B),
        await started(ann, [cam, dee]),
        (await direct(ann, cam)).refused,
        (await rows("person_between_chapters", ann.user, A, cam.user, B))[0].channel_id,
      ],
      [false, "request", "not_found", "not_found", null],
    );
    await give(cam, "Member");
    check(
      "and there is no card of someone they only met there",
      await rows("person_between_chapters", ann.user, A, cam.user, B),
      [],
    );
  });
  await undone(async () => {
    await link(OTHER, A, false);
    await vouch(OTHER, A);
    check(
      "every chapter in it is checked at one school, or two of them would be strangers of another school",
      [
        [await canGroup(ann, far), await canGroup(ann, bo)],
        await started(ann, [far, pat]),
        await started(ann, [far, bo]),
        await undone(async () => {
          await link(OTHER, B, false);
          await vouch(OTHER, B);
          return started(ann, [far, bo]);
        }),
      ],
      [[true, true], true, "not_found", true],
    );
  });
  await undone(async () => {
    await q(
      `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
       values ($1, $2, 'accepted', 'council')`,
      [COUNCIL, B],
    );
    const channel = await group(kim, [jo, bo, sue]);
    await say(channel, kim);
    check(
      "a council's officer adds their other officers and those of its chapters",
      [await everyoneIn(channel, bo), (await row(channel, bo)).chapters.map((c) => [c.name, c.kind])],
      [
        ["Jo", "Kim", "Sue"],
        [
          ["Beta", "chapter"],
          ["IFC", "council"],
        ],
      ],
    );
  });
  await undone(async () => {
    await q(
      `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
       values ($1, $2, 'accepted', 'council')`,
      [COUNCIL, B],
    );
    const sol = await person("Sol Vance", COUNCIL, "Social chair");
    const refused = [await own(kim), await started(kim, [sol, bo])];
    const channel = await group(kim, [jo, bo]);
    await q(`insert into chat_channel_seats (channel_id, user_id, chapter_id) values ($1, $2, $3)`, [
      channel,
      sol.user,
      COUNCIL,
    ]);
    check(
      "a role named like a job makes nobody a council's officer, at the start or by the first words",
      [refused, await say(channel, kim)],
      [[["Jo"], "not_found"], "FR404"],
    );
  });

  // ── The shape of a start ──────────────────────────────────────────────────

  const SHAPES = {
    "one other": () => [bo],
    "nobody": () => [],
    "no list": () => null,
    "the same person twice": () => [bo, bo],
    "the same person for two chapters": () => [bo, at(bo, D)],
    "themselves": () => [bo, ann],
    "themselves for another chapter": () => [bo, at(ann, B)],
    "only their own chapter": async () => {
      const kit = await person("Kit Lowe", A, "Member");
      await findable(kit);
      return [pat, kit];
    },
  };
  for (const [kind, make] of Object.entries(SHAPES)) {
    await undone(async () => {
      check(`${kind} isn't a group`, await started(ann, await make()), "not_found");
    });
  }
  await undone(async () => {
    const many = [];
    for (let i = 0; i < 20; i += 1) {
      const who = await person(`Many ${i}`, B, "Member");
      await findable(who);
      many.push(who);
    }
    // They write to Ann first, who may then add them.
    await findable(ann);
    for (const who of many) {
      await call("send_shared_request", who.user, who.c, ann.user, A, "Hello", next(), 20, 24, 10, 30, 3);
    }
    check(
      "nineteen others fit and twenty don't, and lists of two lengths are nothing",
      [
        await started(ann, many),
        await started(ann, many.slice(0, 19)),
        (await call("start_shared_group", ann.user, A, [bo.user, dee.user], [B], "x", 19, 5, 24)).refused,
      ],
      ["not_found", true, "not_found"],
    );
  });
  await undone(async () => {
    const newer = await person("Nell Hope", A, "Exec board", "Member");
    await q(`update members set created_at = now() - interval '23 hours' where user_id = $1`, [newer.user]);
    const lone = await person("Una Voss", UNCHECKED, "Exec board");
    await stop(dee);
    const stranger = { user: id(99), c: B };
    check(
      "what is wrong with the starter is said first, and the same whoever it is with",
      [
        [await started(newer, [bo, cam]), await started(newer, [bo, stranger])],
        [await started(lone, [bo, cam]), await started(lone, [bo, stranger])],
        [await started(dee, [bo, cam]), await started(dee, [bo, stranger])],
        [await started(lee, [bo, cam]), await started(at(ann, B), [bo, cam])],
        await started(nobody, [bo, cam]),
      ],
      [
        ["too_new", "too_new"],
        ["unchecked", "unchecked"],
        ["stopped", "stopped"],
        ["not_found", "not_found"],
        "not_found",
      ],
    );
  });
  await undone(async () => {
    const first = await start(ann, [bo, dee], { perDay: 2 });
    check(
      "the same people again is the same group and no second one, and the day's count is of groups",
      [
        await start(ann, [dee, bo], { perDay: 2 }),
        await started(ann, [cam, dee], { perDay: 2 }),
        await started(ann, [cam, bo], { perDay: 2 }),
        await started(ann, [cam, { user: id(99), c: B }], { perDay: 2 }),
        await started(ann, [dee, bo], { perDay: 2 }),
        await started(dee, [ann, bo], { perDay: 2 }),
      ],
      [
        { created: false, channel_id: first.channel_id },
        true,
        "daily_limit",
        "daily_limit",
        false,
        true,
      ],
    );
    await q(`update chat_channels set created_at = now() - interval '25 hours' where type = 'SHARED_GROUP'`);
    check("and only for a day", await started(ann, [cam, bo], { perDay: 2 }), true);
  });
  await undone(async () => {
    const channel = await group(ann, [pat, bo]);
    const again = async () => {
      const r = await start(ann, [bo, pat]);
      return r.channel_id === channel ? r.created : "another";
    };
    const seen = [await again()];
    for (const who of [ann, ann, ann, pat]) await say(channel, who);
    seen.push(await again(), (await row(channel, ann)).texts_left, await say(channel, ann));
    await say(channel, bo);
    seen.push(await again());
    check(
      "it answers the group until another chapter has written, so nobody gets three more texts by starting again",
      seen,
      [false, false, 0, "FR002", "another"],
    );
  });
  // The starter leaves one nobody answered, and asks for the same people again.
  const LOOSE = { perDay: 99 };
  await undone(async () => {
    const seen = [];
    for (const texts of [0, 1, 1, 1]) {
      const r = await start(ann, [pat, bo, dee], LOOSE);
      seen.push(r.refused ?? r.created);
      for (let i = 0; i < texts; i += 1) await say(r.channel_id, ann);
      await exit(r.channel_id, ann);
    }
    check(
      "leaving a group by mistake costs nothing, and what was sent in each adds up to three",
      [
        seen,
        await started(ann, [dee, pat, bo], LOOSE),
        await started(ann, [dee, pat, bo], { perDay: 1 }),
        await started(ann, [bo, dee], LOOSE),
        await started(dee, [ann, bo], LOOSE),
      ],
      [[true, true, true, true], "wait", "wait", true, true],
    );
  });
  for (const [kind, before] of Object.entries({
    "nobody has blocked anybody": () => {},
    "one of them had blocked the starter": () => block(cam, ann),
  })) {
    await undone(async () => {
      await before();
      const channel = await group(ann, [pat, cam, dee]);
      for (const who of [ann, ann, ann, pat]) await say(channel, who);
      await exit(channel, ann);
      const again = () => started(ann, [pat, cam, dee], LOOSE);
      check(
        `after three texts and leaving, it is refused until another chapter writes or one of them leaves: ${kind}`,
        [
          await again(),
          await undone(async () => [await say(channel, dee), await again()]),
          await undone(async () => [await exit(channel, dee), await again()]),
          await undone(async () => {
            await q(`delete from chapters where id = $1`, [B]);
            return [await started(ann, [pat, dee], LOOSE), (await start(ann, [pat, dee], LOOSE)).channel_id ?? null];
          }),
        ],
        ["wait", ["ok", true], [true, true], ["wait", null]],
      );
    });
  }
  await undone(async () => {
    const channel = await group(ann, [bo, dee]);
    await block(ann, bo);
    check(
      "asked again once somebody in it can't be added, it is refused like a new one",
      [await started(ann, [bo, dee]), await say(channel, ann)],
      ["not_found", "FR404"],
    );
  });

  // ── The first words ───────────────────────────────────────────────────────

  const reads = async (channel, who) => (await wire(channel, who)).topic;
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    const seen = async () => [
      (await row(channel, ann)) !== null,
      ...(await Promise.all([pat, bo, dee].map(async (who) => (await row(channel, who)) !== null))),
    ];
    const before = [
      await seen(),
      await Promise.all([pat, bo, dee].map((who) => reads(channel, who))),
      await everythingHeld(channel, bo),
    ];
    const signalled = await heard(() => say(channel, ann));
    check(
      "a group nobody has written in is its starter's alone, and its first message shows it to everyone",
      [before, signalled, await seen(), await Promise.all([pat, bo, dee].map((who) => reads(channel, who)))],
      [
        [[true, false, false, false], [false, false, false], NOTHING],
        ["Ann", "Bo", "Dee", "Pat"],
        [true, true, true, true],
        [true, true, true],
      ],
    );
    check(
      "someone outside it has nothing, and someone in it has nothing for another chapter",
      [
        await everythingHeld(channel, cam),
        await everythingHeld(channel, lee),
        [await list(at(bo, A)), await seat(channel, at(bo, A)), await say(channel, at(bo, A))],
      ],
      [NOTHING, NOTHING, [[], null, "FR404"]],
    );
  });
  for (const [kind, change] of Object.entries({
    "whoever starts it lost their job": () => give(ann, "Member"),
    "somebody in it became an alum": () => give(bo, "Exec board", "Alumni"),
    "somebody of the starter's chapter turned the switch off": () =>
      q(`select * from set_chat_findable($1, $2, false)`, [pat.user, A]),
    "everyone from another chapter left theirs": async () => {
      await leave(bo);
      await leave(dee);
    },
  })) {
    await undone(async () => {
      const channel = await group(ann, [pat, bo, dee]);
      await change();
      check(
        `${kind} before the first words: they are refused, and nobody is shown it`,
        [await say(channel, ann), await reads(channel, pat), (await one(`select count(*)::int as n from chat_messages where channel_id = $1`, [channel])).n],
        ["FR404", false, 0],
      );
    });
    await undone(async () => {
      const channel = await group(ann, [pat, bo, dee]);
      await say(channel, ann);
      await change();
      check(`${kind} after them: it goes on`, await say(channel, ann), "ok");
    });
  }
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    const left = async () => [await call("shared_texts_left", channel, ann.user), await call("shared_texts_left", channel, pat.user)];
    const seen = [
      await left(),
      await say(channel, ann, { kind: "poll" }),
      await say(channel, ann, { metadata: { gif: {} } }),
      await say(channel, ann, { metadata: { attachment_count: 1 } }),
      await reads(channel, bo),
      await say(channel, ann, { client: "one" }),
      await say(channel, ann, { client: "one" }),
      await say(channel, pat),
      await left(),
      await say(channel, ann),
      await say(channel, ann),
      await say(channel, ann),
      await left(),
      [await call("shared_texts_left", channel, bo.user), (await row(channel, bo)).texts_left],
    ];
    check(
      "three texts and nothing but text for each of them until another chapter writes; one of their own lifts nothing",
      seen,
      [[3, 3], "FR001", "FR001", "FR001", false, "ok", "23505", "ok", [2, 2], "ok", "ok", "FR002", [0, 2], [null, null]],
    );
    await say(channel, bo, { metadata: { attachment_count: 1 } });
    check(
      "an answer lifts it for everyone, and it stays lifted when whoever answered is gone",
      [
        await left(),
        await say(channel, ann, { metadata: { attachment_count: 1 } }),
        [await exit(channel, bo), await left()],
        await say(channel, pat, { kind: "poll" }),
      ],
      [[null, null], "ok", [true, [null, null]], "ok"],
    );
  });

  // ── What the list says ────────────────────────────────────────────────────

  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    await say(channel, ann, { id: id(31) });
    const { channel_id: other } = await direct(ann, bo);
    await say(other, ann, { id: id(32) });
    const r = await row(channel, bo);
    check(
      "a row: everyone else by name, every chapter, and what was said",
      {
        name: r.name,
        people: r.people,
        chapters: r.chapters,
        closed: r.closed,
        unread: [r.unread_count, r.mention_count],
        latest: [r.latest.message_id, r.latest.sender_name, r.latest.from_chapter_id, r.latest.read_status],
      },
      {
        name: "group-dm-1",
        people: [ann, dee, pat].map((who) => ({
          name: who.name,
          user_id: who.user,
          avatar_url: null,
          chapter_id: who.c,
        })),
        chapters: [
          ["Alpha", A],
          ["Beta", B],
          ["Delta", D],
        ].map(([chapterName, c]) => ({ id: c, kind: "chapter", name: chapterName, branding: {} })),
        closed: false,
        unread: [1, 0],
        latest: [id(31), "Ann Reyes", A, null],
      },
    );
    check(
      "a group is in its own list and never among the direct ones, for either side",
      [
        (await list(ann)).map((x) => x.channel_id === channel),
        (await rows("shared_dms", A, ann.user)).map((x) => x.channel_id === other),
        (await rows("shared_dms", B, bo.user)).map((x) => x.channel_id === other),
        await rows("shared_dms", D, dee.user),
      ],
      [[true], [true], [true], []],
    );
    const status = async () => (await row(channel, ann)).latest.read_status;
    const seen = [await status()];
    await read(channel, bo);
    await read(channel, pat);
    seen.push(await status());
    await read(channel, dee);
    seen.push(await status());
    await undone(async () => {
      await q(`insert into user_settings (user_id, read_receipts) values ($1, false)
               on conflict (user_id) do update set read_receipts = false`, [pat.user]);
      seen.push(await status());
    });
    await undone(async () => {
      await q(`insert into user_settings (user_id, read_receipts) values ($1, false)
               on conflict (user_id) do update set read_receipts = false`, [ann.user]);
      seen.push(await status());
    });
    await block(pat, ann);
    seen.push(await status());
    check(
      "it is read once every one of them has read it, never for someone who doesn't tell or who blocked them",
      seen,
      ["sent", "sent", "read", "sent", "sent", "sent"],
    );
    check(
      "the people list has no class year or bio, and only the role that makes an officer",
      (await people(channel, bo)).people.map((p) => [p.name, p.title, p.class_year, p.bio, p.here]),
      [
        ["Ann Reyes", "Exec board", null, null, true],
        ["Bo Li", "Exec board", null, null, true],
        ["Dee Hart", "Exec board", null, null, true],
        ["Pat Moss", null, null, null, true],
      ],
    );
    check(
      "it can't be hidden, and nobody in it can be reported as a whole conversation",
      [
        await rows("hide_direct_message", channel, A, ann.user),
        await call("report_shared_person", bo.user, B, channel, ann.user, "harassment", null),
      ],
      [[], null],
    );
  });

  // ── Naming ────────────────────────────────────────────────────────────────

  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    const seen = [await name(channel, ann, "Early")];
    await say(channel, ann);
    seen.push(await name(channel, ann, "Early"), await name(channel, pat, "Early"));
    await say(channel, pat);
    seen.push(await name(channel, pat, "Early"), (await row(channel, bo)).name);
    await say(channel, bo);
    seen.push(await name(channel, pat, "Formal"), (await row(channel, bo)).name);
    check(
      "a name is refused until another chapter has written, and then anyone's",
      seen,
      [false, false, false, false, "group-dm-1", true, "Formal"],
    );
    await stop(ann);
    const { channel_id: other } = await direct(bo, dee);
    check(
      "never by someone Frapp stopped, someone outside, for another chapter, by nobody, or of anything else",
      [
        await name(channel, ann, "No"),
        await name(channel, cam, "No"),
        await name(channel, at(bo, A), "No"),
        await name(channel, null, "No"),
        await name(other, bo, "No"),
        (await row(channel, bo)).name,
      ],
      [false, false, false, false, false, "Formal"],
    );
  });

  // ── Leaving ───────────────────────────────────────────────────────────────

  const here = async (channel, who) =>
    (await people(channel, who)).people.map((p) => [p.name, p.here, p.chapter_name]);
  await undone(async () => {
    const channel = await group(ann, [bo, dee]);
    await say(channel, ann);
    await say(channel, bo);
    const seen = [
      await exit(channel, null),
      await exit(channel, at(bo, A)),
      await exit(channel, cam),
      await exit(channel, bo),
      await exit(channel, bo),
    ];
    const after = [await everythingHeld(channel, bo), await everyoneIn(channel, ann)];
    check(
      "leaving is once, theirs alone, and at once; the words keep their name and chapter",
      [seen, after, await here(channel, ann)],
      [
        [false, false, false, true, false],
        [NOTHING, ["Dee"]],
        [
          ["Ann Reyes", true, "Alpha"],
          ["Bo Li", false, "Beta"],
          ["Dee Hart", true, "Delta"],
        ],
      ],
    );
    await exit(channel, dee);
    const last = await row(channel, ann);
    check(
      "the last one keeps it, closed, with nobody to write to or name it for, and can leave",
      [
        last.people,
        last.closed,
        last.texts_left,
        (await seat(channel, ann)).closed,
        last.chapters.map((c) => c.name),
        await name(channel, ann, "Mine"),
        await exit(channel, ann),
        await row(channel, ann),
        (await one(`select count(*)::int as n from chat_messages where channel_id = $1`, [channel])).n,
      ],
      [[], true, null, true, ["Alpha"], false, true, null, 2],
    );
  });

  /** Someone out of their chapter while the others talk, and back. */
  const awayAndBack = async (who, before) =>
    undone(async () => {
      await before?.();
      const channel = await group(ann, [pat, cam, dee]);
      await say(channel, ann);
      await say(channel, dee);
      await leave(who);
      const out = await everythingHeld(channel, who);
      const others = await everyoneIn(channel, ann);
      await say(channel, ann);
      await join(who, "Exec board", "Member");
      await say(channel, dee);
      const seats = (
        await one(`select count(*)::int as n from chat_channel_seats where channel_id = $1 and user_id = $2`, [
          channel,
          who.user,
        ])
      ).n;
      return [out, others, await everythingHeld(channel, who), await everyoneIn(channel, ann), seats];
    });
  const GONE = [NOTHING, ["Dee", "Pat"], NOTHING, ["Dee", "Pat"], 0];
  check("leaving the chapter ends the place for good: back in it, they have nothing", await awayAndBack(cam), GONE);
  check(
    "and it is the same to the others for someone who had blocked the starter",
    await awayAndBack(cam, () => block(cam, ann)),
    GONE,
  );
  await undone(async () => {
    const { channel_id: pair } = await direct(ann, cam);
    await say(pair, ann);
    const channel = await group(ann, [cam, dee]);
    await say(channel, ann);
    await join(at(cam, D), "Member");
    await leave(at(cam, D));
    const other = [(await row(channel, cam)) !== null, (await rows("shared_dms", B, cam.user)).length];
    await leave(cam);
    await join(cam, "Exec board", "Member");
    check(
      "leaving another chapter ends nothing, and a direct conversation comes back as before",
      [other, (await row(channel, cam)) !== null, (await rows("shared_dms", B, cam.user)).length],
      [[true, 1], false, 1],
    );
  });
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    await say(channel, ann);
    await say(channel, bo);
    await give(bo, "Alumni");
    const alum = [(await row(channel, bo)) !== null, await say(channel, bo)];
    const { role_ids: kept } = await one(`select role_ids from members where user_id = $1`, [bo.user]);
    await q(`update members set role_ids = '{}' where user_id = $1`, [bo.user]);
    await q(`update roles set permissions = '{}' where chapter_id = $1`, [B]);
    const shut = [await row(channel, bo), await everyoneIn(channel, ann)];
    await q(`update roles set permissions = '{members:view}' where chapter_id = $1`, [B]);
    await q(`update members set role_ids = $2 where user_id = $1`, [bo.user, kept]);
    check(
      "an alum keeps it and can write; someone whose roles show them nobody is out until they do",
      [alum, shut, (await row(channel, bo)) !== null],
      [[true, "ok"], [null, ["Dee", "Pat"]], true],
    );
  });
  await undone(async () => {
    const channel = await group(ann, [bo, cam, dee]);
    await say(channel, ann);
    await say(channel, bo);
    await q(`delete from chapters where id = $1`, [B]);
    const r = await row(channel, ann);
    check(
      "a deleted chapter's people are gone from it and its words stay under its name",
      [
        r.people.map((p) => p.name),
        r.chapters.map((c) => c.name),
        r.closed,
        await here(channel, dee),
        await wire(channel, bo),
        await say(channel, ann),
      ],
      [
        ["Dee Hart"],
        ["Alpha", "Delta"],
        false,
        [
          ["Ann Reyes", true, "Alpha"],
          ["Bo Li", false, "Beta"],
          ["Cam Ortiz", false, "Beta"],
          ["Dee Hart", true, "Delta"],
        ],
        NOTHING.wire,
        "ok",
      ],
    );
    await q(`delete from chapters where id = $1`, [D]);
    check(
      "and with every other chapter gone it is closed",
      [(await row(channel, ann)).closed, (await seat(channel, ann)).closed],
      [true, true],
    );
  });
  await undone(async () => {
    const channel = await group(ann, [bo, dee]);
    await say(channel, ann);
    await say(channel, bo);
    await q(`select anonymize_user($1)`, [bo.user]);
    check(
      "a deleted account's place goes, and what they said stays under no name",
      [
        await everyoneIn(channel, ann),
        (await row(channel, ann)).latest.sender_name,
        (await row(channel, ann)).latest.from_chapter_id,
        await call("shared_texts_left", channel, ann.user),
        (await one(`select count(*)::int as n from chat_channel_seats where user_id = $1`, [bo.user])).n,
      ],
      [["Dee"], "Deleted User", null, 2, 0],
    );
  });

  // Words with no chapter on them are nobody's answer, whoever's they were.
  const gone = (who) => q(`select anonymize_user($1)`, [who.user]);
  const deleted = (c) => q(`delete from chapters where id = $1`, [c]);
  const textsLeft = (channel, ...who) =>
    Promise.all(who.map((w) => call("shared_texts_left", channel, w.user)));
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    for (const who of [ann, ann, ann, pat]) await say(channel, who);
    await gone(pat);
    check(
      "someone of the starter's own chapter deleting their account isn't another chapter answering",
      [
        await textsLeft(channel, ann),
        await say(channel, ann),
        await name(channel, ann, "Formal"),
        await start(ann, [bo, dee]),
      ],
      [[0], "FR002", false, { created: false, channel_id: channel }],
    );
  });
  for (const [what, end] of Object.entries({
    account: () => gone(bo),
    chapter: () => deleted(B),
  })) {
    await undone(async () => {
      const channel = await group(ann, [pat, bo, dee]);
      for (const who of [ann, ann, bo, ann, ann]) await say(channel, who);
      const answered = await textsLeft(channel, ann, pat, dee);
      await end();
      const limited = [
        await textsLeft(channel, ann, pat, dee),
        await say(channel, ann),
        await name(channel, pat, "Formal"),
        await start(ann, [pat, dee]),
      ];
      await say(channel, dee);
      check(
        `the only one who answered loses their ${what}: the limit is back until another chapter writes`,
        [answered, limited, await textsLeft(channel, ann, pat, dee), await name(channel, pat, "Formal")],
        [
          [null, null, null],
          [[0, 3, null], "FR002", false, { created: false, channel_id: channel }],
          [null, null, null],
          true,
        ],
      );
    });
  }
  await undone(async () => {
    const channel = await group(ann, [bo, dee]);
    await say(channel, ann);
    await gone(ann);
    const quiet = await textsLeft(channel, bo, dee);
    await say(channel, bo);
    check(
      "the starter's account is deleted: the others have the limit with each other, and one answer lifts it",
      [quiet, await textsLeft(channel, bo, dee), await say(channel, dee), await textsLeft(channel, bo, dee)],
      [[3, 3], [2, null], "ok", [null, null]],
    );
  });

  // Someone who left has no place to keep their chapter's name, so it is given one.
  for (const [how, go] of Object.entries({
    "the group": (channel) => exit(channel, bo),
    "their chapter": () => leave(bo),
  })) {
    await undone(async () => {
      const channel = await group(ann, [bo, cam, dee]);
      for (const who of [ann, bo, bo, dee]) await say(channel, who);
      await exit(channel, cam);
      await go(channel);
      const seenBy = async (who) => {
        const { read_status: status } = (await row(channel, who)).latest;
        return [
          await everyoneIn(channel, who),
          (await row(channel, who)).chapters.map((c) => c.name),
          named((await rows("chat_channel_shown_people", channel)).map((r) => r.user_id)),
          (await seat(channel, who)).closed,
          (await row(channel, who)).closed,
          await textsLeft(channel, who),
          status,
        ];
      };
      await read(channel, ann);
      const before = await seenBy(dee);
      await deleted(B);
      check(
        `someone wrote and left ${how}, and then their old chapter is deleted: its name stays on their words`,
        await here(channel, ann),
        [
          ["Ann Reyes", true, "Alpha"],
          ["Bo Li", false, "Beta"],
          ["Dee Hart", true, "Delta"],
        ],
      );
      check(
        `and they are counted nowhere and have nothing (left ${how})`,
        [before, await seenBy(dee), await everythingHeld(channel, bo)],
        [
          [["Ann"], ["Alpha", "Delta"], ["Ann", "Dee"], false, false, [null], "read"],
          [["Ann"], ["Alpha", "Delta"], ["Ann", "Dee"], false, false, [null], "read"],
          NOTHING,
        ],
      );
      await exit(channel, dee);
      const last = [(await row(channel, ann)).closed, await textsLeft(channel, ann)];
      await gone(bo);
      check(
        `it is closed once they are all that is left, and their name goes with their account (left ${how})`,
        [last, await here(channel, ann)],
        [
          [true, [null]],
          [
            ["Ann Reyes", true, "Alpha"],
            ["Dee Hart", false, "Delta"],
            ["Deleted User", false, null],
          ],
        ],
      );
    });
  }
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    await say(channel, ann);
    const { channel_id: pair } = await direct(ann, bo);
    await say(pair, ann);
    await say(pair, bo);
    await say(channel, bo, { id: id(41) });
    await q(`update chat_messages set is_deleted = true where id = $1`, [id(41)]);
    await exit(channel, bo);
    await deleted(B);
    check(
      "someone whose words here were all removed is given no name back, and a direct conversation has its own",
      [(await here(channel, ann)).map(([who]) => who), await here(pair, ann)],
      [
        ["Ann Reyes", "Dee Hart", "Pat Moss"],
        [
          ["Ann Reyes", true, "Alpha"],
          ["Bo Li", false, "Beta"],
        ],
      ],
    );
  });
  await undone(async () => {
    await q(
      `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
       values ($1, $2, 'accepted', 'council')`,
      [COUNCIL, B],
    );
    const { id: job } = await one(
      `select id from chat_channels where chapter_id = $1 and council_job = 'exec board'`,
      [COUNCIL],
    );
    const wrote = await say(job, bo);
    await deleted(B);
    check(
      "a council's channel keeps no places, so a deleted chapter's officer who wrote there is given none",
      [wrote, await q(`select user_id from chat_channel_seats where channel_id = $1`, [job])],
      ["ok", []],
    );
  });
  await undone(async () => {
    const channel = await group(ann, [pat, bo, dee]);
    await deleted(B);
    check(
      "a chapter is deleted before the first words: those left are its people, for a second start and for the words",
      [await start(ann, [pat, dee]), await say(channel, ann), await everyoneIn(channel, dee)],
      [{ created: false, channel_id: channel }, "ok", ["Ann", "Pat"]],
    );
  });

  // ── The table and the callers ─────────────────────────────────────────────

  const refusedBy = async (sql, params) => {
    await db.exec("savepoint shape");
    try {
      await q(sql, params);
      return "ok";
    } catch (e) {
      return e.constraint ?? e.code;
    } finally {
      await db.exec("rollback to savepoint shape");
    }
  };
  check(
    "no chapter owns one, it has no pair of seats, and nothing of a chapter's channel can be set on it",
    [
      await refusedBy(`insert into chat_channels (name, type) values ('g', 'SHARED_GROUP')`),
      await refusedBy(`insert into chat_channels (name, type, chapter_id) values ('g', 'SHARED_GROUP', $1)`, [A]),
      await refusedBy(`insert into chat_channels (name, type, seat_pair) values ('g', 'SHARED_GROUP', 'x')`),
      await refusedBy(`insert into chat_channels (name, type, is_read_only) values ('g', 'SHARED_GROUP', true)`),
      await refusedBy(`insert into chat_channels (name, type, archived_at) values ('g', 'SHARED_GROUP', now())`),
    ],
    [
      "ok",
      "chat_channels_owner_check",
      "chat_channels_seat_pair_check",
      "chat_channels_shared_fixed",
      "chat_channels_shared_fixed",
    ],
  );
  check(
    "asked for nobody, nothing answers",
    [
      await rows("shared_groups", A, null),
      await rows("shared_groups", null, ann.user),
      await rows("shared_group_own_people", null, A),
      await call("shared_conversation_people", id(97), null),
      (await call("start_shared_group", null, null, null, null, null, null, null, null)).refused,
    ],
    [[], [], [], null, "not_found"],
  );

  const CALLED = [
    "chat_channel_shown_people",
    "find_people_between_chapters",
    "leave_shared_group",
    "name_shared_group",
    "person_between_chapters",
    "shared_group_own_people",
    "shared_groups",
    "start_shared_group",
  ];
  const INSIDE = [
    "chat_reach_people",
    "chat_seat_reads",
    "members_leave_shared_groups",
    "shared_dm_shown",
    "shared_group_can_hold",
  ];
  const ALL = [...CALLED, ...INSIDE];
  check(
    "the API calls these eight and nothing else here, and no client calls any",
    [
      (
        await one(
          `select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace and proname = any ($1)`,
          [ALL],
        )
      ).n,
      await callable("service_role", ALL),
      await callable("authenticated", ALL),
      await callable("anon", ALL),
    ],
    [ALL.length, CALLED, [], []],
  );
} catch (e) {
  miss();
  console.log(`ERR   groups between chapters\n        ↳ ${e.message} ${e.where ?? ""}\n${e.stack}`);
} finally {
  await db.exec("rollback");
}
