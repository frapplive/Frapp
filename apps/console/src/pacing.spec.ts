import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { attribute, DEFAULT_USE, hasRoom, learn, LEARN_LEAST, newNeed, nextRoom, noRoomWords, paceKind, readPacing, roomFor, stillNeeded, type Pace, type Span } from "./pacing.js";
import { DEFAULT_METER_STOPS, pacingSettings, setMeterStops } from "./settings.js";
import { OWNER, testDatabase } from "./testing/harness.js";

/**
 * Pacing the 5-hour window (#7467; the pacing page, picked as drawn 2026-12-09): a start goes only to an account with room
 * for it and its running agents to finish under the stop line before the window resets.
 */

const NOW = new Date("2026-12-09T18:25:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const FIGURES = { ...DEFAULT_USE };
const STOP = DEFAULT_METER_STOPS.session;

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

describe("what a start uses, from the usage history", () => {
  it("shares each rise among the starts running then, and counts what a reset window shows as new use", () => {
    const spans: Span[] = [
      { id: 1, kind: "build", from: at(0), to: at(60) },
      { id: 2, kind: "build", from: at(0), to: at(30) },
    ];
    const readings = [
      { at: at(0), session: 2 },
      { at: at(20), session: 22 },
      { at: at(40), session: 32 },
      // The window reset: 4% used since.
      { at: at(50), session: 4 },
      // Nothing running: unattributed.
      { at: at(90), session: 9 },
    ];
    const used = attribute(readings, spans);
    // 0 to 20: 20 shared by both; 20 to 40: 10 shared (the second ran until 30); 40 to 50: the reset's 4 is the first's
    // alone; 50 to 90: 5 more, the first ran until 60.
    expect(used.get(1)).toBe(10 + 5 + 4 + 5);
    expect(used.get(2)).toBe(10 + 5);
  });

  it("learns the median of each kind once LEARN_LEAST finished starts are covered, and keeps the default before", () => {
    const builds: Span[] = Array.from({ length: LEARN_LEAST }, (_, i) => ({ id: i + 1, kind: "build", from: at(i * 100), to: at(i * 100 + 40) }));
    // Each build alone in its hour, using 10, 12, 14, 16, 18.
    const readings = builds.flatMap((span, i) => [
      { at: span.from, session: 0 },
      { at: span.to, session: 10 + i * 2 },
    ]);
    const learned = learn(new Map([["1\nA", { readings, spans: builds }]]));
    expect(learned.build).toEqual({ use: 14, minutes: 40, learnedFrom: LEARN_LEAST });
    expect(learned.plan).toBe(DEFAULT_USE.plan);
    // Deep builds (#7010) are learned apart: the standard ones above leave the deep figure at its default, and five deep ones learn it.
    expect(learned.deep_build).toBe(DEFAULT_USE.deep_build);
    expect(learn(new Map([["1\nA", { readings, spans: builds.map((span) => ({ ...span, kind: "deep_build" as const })) }]]))).toMatchObject({ build: DEFAULT_USE.build, deep_build: { use: 14, minutes: 40, learnedFrom: LEARN_LEAST } });
    // One build short, the default stands; a run the history does not cover is not counted.
    expect(learn(new Map([["1\nA", { readings, spans: [...builds.slice(1), { id: 9, kind: "build", from: at(-60), to: at(-20) }] }]])).build).toBe(DEFAULT_USE.build);
  });

  it("does not learn from a start its account's limit cut off", () => {
    const builds: Span[] = Array.from({ length: LEARN_LEAST }, (_, i) => ({ id: i + 1, kind: "build", from: at(i * 100), to: at(i * 100 + 40) }));
    // Each ends as its window reaches 100%: the limit stopped it, so its use is no whole run's.
    const readings = builds.flatMap((span) => [
      { at: span.from, session: 0 },
      { at: span.to, session: 100 },
    ]);
    expect(learn(new Map([["1\nA", { readings, spans: builds }]])).build).toBe(DEFAULT_USE.build);
  });

  it("does not learn from a start the limit paused, whose last call came after the reset, nor one that said it hit the limit", () => {
    const builds: Span[] = Array.from({ length: LEARN_LEAST }, (_, i) => ({ id: i + 1, kind: "build", from: at(i * 300), to: at(i * 300 + 200) }));
    // Each window fills to 90% while it runs, then resets, and it picks up in the fresh one: the readings near its last call are low.
    const readings = builds.flatMap((span) => [
      { at: span.from, session: 0 },
      { at: at(span.from.getTime() / 60_000 - NOW.getTime() / 60_000 + 50), session: 90 },
      { at: at(span.from.getTime() / 60_000 - NOW.getTime() / 60_000 + 190), session: 5 },
      { at: span.to, session: 8 },
    ]);
    expect(learn(new Map([["1\nA", { readings, spans: builds }]])).build).toBe(DEFAULT_USE.build);
    const calm = builds.map((span) => ({ ...span, to: at(span.from.getTime() / 60_000 - NOW.getTime() / 60_000 + 40) }));
    const calmReadings = calm.flatMap((span) => [
      { at: span.from, session: 0 },
      { at: span.to, session: 20 },
    ]);
    expect(learn(new Map([["1\nA", { readings: calmReadings, spans: calm }]])).build.learnedFrom).toBe(LEARN_LEAST);
    expect(learn(new Map([["1\nA", { readings: calmReadings, spans: calm.map((span) => ({ ...span, limitHit: true })) }]])).build).toBe(DEFAULT_USE.build);
  });

  it("shares a rise with a start still running, without learning from it", () => {
    const builds: Span[] = Array.from({ length: LEARN_LEAST }, (_, i) => ({ id: i + 1, kind: "build", from: at(i * 100), to: at(i * 100 + 40) }));
    // Beside each, a plan still running then: each rise is split two ways, and the plan's half is not a learned figure.
    const running: Span[] = builds.map((span, i) => ({ id: 100 + i, kind: "plan", from: span.from, to: span.to, finished: false }));
    const readings = builds.flatMap((span) => [
      { at: span.from, session: 0 },
      { at: span.to, session: 20 },
    ]);
    const learned = learn(new Map([["1\nA", { readings, spans: [...builds, ...running] }]]));
    expect(learned.build).toEqual({ use: 10, minutes: 40, learnedFrom: LEARN_LEAST });
    expect(learned.plan).toBe(DEFAULT_USE.plan);
  });

  it("names a resumed build a build, a fix a fix, and the rest plans", () => {
    expect([paceKind("build"), paceKind("resume", "build"), paceKind("resume", "plan"), paceKind("chore"), paceKind("investigate"), paceKind("answer"), paceKind("job")]).toEqual(["build", "build", "plan", "chore", "plan", "plan", "build"]);
    // A deep start's build and plan are their own kinds (#7010); a fix is never deep.
    expect([paceKind("build", null, "deep"), paceKind("resume", "build", "deep"), paceKind("plan", null, "deep"), paceKind("chore", null, "deep"), paceKind("plan", null, "standard")]).toEqual(["deep_build", "deep_build", "deep_plan", "chore", "plan"]);
  });
});

describe("room under the 5-hour line", () => {
  const pace = (over: Partial<Pace> = {}): Pace => ({ used: 0, resetsAt: at(300), needed: 0, running: 0, ...over });

  it("takes four builds into an empty window: Burner's five on Dec 9 were all still working at 76%", () => {
    let p = pace({ used: 2 });
    let taken = 0;
    while (hasRoom(p, "build", FIGURES, STOP, NOW)) {
      taken += 1;
      p = { ...p, needed: p.needed + stillNeeded({ id: taken, kind: "build", from: NOW, used: 0 }, FIGURES, p.resetsAt, NOW), running: taken };
    }
    expect(taken).toBe(4);
    expect(roomFor(pace({ used: 2 }), "build", FIGURES, STOP, NOW)).toBe(4);
    // A plan still fits where a build does not.
    expect([hasRoom(pace({ used: 80 }), "build", FIGURES, STOP, NOW), hasRoom(pace({ used: 80 }), "plan", FIGURES, STOP, NOW)]).toEqual([false, true]);
  });

  it("reserves a running start's pace for the rest of its run, never less than a third of one, and only until the reset", () => {
    const build = FIGURES.build;
    const kindRate = build.use / build.minutes;
    // Five minutes in: its kind's pace, for the 70 minutes of its usual run left.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-5), used: 1 }, FIGURES, at(300), NOW)).toBeCloseTo((build.use / build.minutes) * 70);
    // Twenty minutes in, 8% used: its own pace (0.4% a minute) for the 55 minutes left.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-20), used: 8 }, FIGURES, at(300), NOW)).toBeCloseTo(0.4 * 55);
    // Ten minutes left of the window: only what falls before the reset.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-20), used: 8 }, FIGURES, at(10), NOW)).toBeCloseTo(0.4 * 10);
    // Past its kind's usual length it still works: a third of a run (25 minutes) at its own pace, as Burner's builds at 50 to 60
    // minutes on Dec 9 were, which the old rule took to be done.
    // Its own pace (0.2% a minute) is slower than its kind's, so its kind's stands.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-90), used: 18 }, FIGURES, at(300), NOW)).toBeCloseTo(kindRate * 25);
    // Paused three hours at the limit, now picked up in a fresh window: the hours it used nothing don't slow its pace.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-230), used: 15 }, FIGURES, at(290), NOW)).toBeCloseTo(kindRate * 25);
    // A rise it shared with the owner's own chat makes it look fast: its pace counts up to twice its kind's.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-30), used: 30 }, FIGURES, at(300), NOW)).toBeCloseTo(2 * kindRate * 45);
    // Its pull request up and watching the checks: ten minutes at its kind's pace, a fix round at most.
    expect(stillNeeded({ id: 1, kind: "build", from: at(-80), used: 20, waiting: true }, FIGURES, at(300), NOW)).toBeCloseTo(kindRate * 10);
  });

  it("has room near the reset even when nearly full: the work lands in a fresh window", () => {
    const late = pace({ used: 88, resetsAt: at(8) });
    expect(newNeed("build", FIGURES, late.resetsAt, NOW)).toBeCloseTo(FIGURES.build.use * (8 / FIGURES.build.minutes));
    expect(hasRoom(late, "build", FIGURES, STOP, NOW)).toBe(true);
    expect(hasRoom(pace({ used: 88, resetsAt: at(120) }), "build", FIGURES, STOP, NOW)).toBe(false);
  });

  it("says when room comes next: now, when a start would need little enough before the reset, or the reset", () => {
    expect(nextRoom(pace({ used: 2 }), "build", FIGURES, STOP, NOW)).toEqual(NOW);
    // 85% used: 10% slack, a build fits once it needs 10 of its 22 before the reset, about 34 minutes before it (11:25 PM).
    expect(nextRoom(pace({ used: 85, resetsAt: at(300) }), "build", FIGURES, STOP, NOW)).toEqual(new Date("2026-12-09T22:50:54.545Z"));
    expect(nextRoom(pace({ used: 50, needed: 50, resetsAt: at(300) }), "build", FIGURES, STOP, NOW)).toEqual(at(300));
    const said = noRoomWords([{ label: "Burner Account", pace: pace({ used: 50, needed: 50, resetsAt: at(300) }) }], "build", { expected: FIGURES, stops: DEFAULT_METER_STOPS }, NOW);
    expect(said.words).toBe("No account has room · next room about 6:25 PM on Burner Account");
    expect(said.confirm).toBe("Burner Account's 5-hour window may fill before its agents finish. Any agent cut off pauses and picks up at 6:25 PM. Start anyway?");
  });
});

describe("reading each account's pace", () => {
  it("reads used and still needed from a fresh reading and the starts running there; a stale reading is not paced", async () => {
    const db = await testDatabase();
    open.push(db);
    const reading = (label: string, readAt: Date, percent: number) =>
      db.query("insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, $3, null, $4::jsonb)", [
        OWNER.id,
        label,
        readAt,
        JSON.stringify([
          { kind: "session", percent, resetsAt: at(240).toISOString(), model: null },
          { kind: "weekly_all", percent: 10, resetsAt: at(5000).toISOString(), model: null },
        ]),
      ]);
    await reading("Burner Account", NOW, 30);
    await reading("Old", at(-60), 10);
    // Two builds made in Burner, no session yet: each holds its slot and needs the rest of a build's run at its kind's pace.
    for (const id of [1, 2])
      await db.query(
        "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values ($2, $3, 'Burner Account', 'build', $1, $2, $3, 'started', $4)",
        [id, OWNER.id, OWNER.login, at(-5)],
      );
    // A third, its pull request up and its session watching the checks: ten minutes at its kind's pace.
    const { rows } = await db.query<{ id: number }>(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at, taken_at) values ($2, $3, 'Burner Account', 'build', $1, $2, $3, 'started', $4, $4) returning id",
      [3, OWNER.id, OWNER.login, at(-60)],
    );
    await db.query("insert into console.agent_connections (github_id, github_login, label, client_id, created_at) values ($1, $2, 'Burner Account', 'c', now())", [OWNER.id, OWNER.login]);
    await db.query(
      "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, state) select 'watching', c.id, $1, $2, 3, 'waiting_for_review' from console.agent_connections c",
      [at(-60), at(-2)],
    );
    await db.query("update console.agent_starts set bound_session = 'watching' where id = $1", [rows[0]!.id]);
    const pacing = await readPacing(db, NOW, 10);
    const rate = DEFAULT_USE.build.use / DEFAULT_USE.build.minutes;
    expect(pacing.paces.get(`${OWNER.id}\nBurner Account`)).toEqual({ used: 30, resetsAt: at(240), needed: Math.round(2 * rate * (DEFAULT_USE.build.minutes - 5) + rate * 10), running: 3 });
    expect(pacing.paces.has(`${OWNER.id}\nOld`)).toBe(false);
    expect(pacing).toMatchObject({ keepRoom: true, stops: DEFAULT_METER_STOPS });
  });

  it("keeps the owner's switch and stop lines together", async () => {
    const db = await testDatabase();
    open.push(db);
    expect(await pacingSettings(db)).toEqual({ session: 95, weekly: 95, keepRoom: true });
    await setMeterStops(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, { session: 90, weekly: 97, keepRoom: false }, NOW);
    expect(await pacingSettings(db)).toEqual({ session: 90, weekly: 97, keepRoom: false });
    expect((await readPacing(db, NOW, 10)).keepRoom).toBe(false);
  });
});
