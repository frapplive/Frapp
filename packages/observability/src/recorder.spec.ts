import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRecorder,
  type PostRows,
  type Recorder,
  type RowsPost,
  type StartedCall,
} from "./recorder";
import type { ClientRow } from "./row";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

let ids = 0;
/** A device: what is on its disk, what the API was sent, and what it answers. */
function device(disk = new Map<string, string>()) {
  let answer: number | null = 204;
  const posts: RowsPost[] = [];
  const post: PostRows = vi.fn(async (body: RowsPost) => {
    posts.push(structuredClone(body));
    return answer;
  });
  const onBroken = vi.fn();
  const recorder = createRecorder({
    store: {
      getAllKeys: () => [...disk.keys()],
      getItem: (key) => disk.get(key) ?? null,
      setItem: (key, value) => disk.set(key, value),
      removeItem: (key) => disk.delete(key),
    },
    newId: () =>
      `${String(++ids).padStart(8, "0")}-0000-4000-8000-000000000000`,
    version: "1.2.0",
    updateId: "0A1B2C3D-0000-4000-8000-000000000000",
    onBroken,
  });
  const connect = (
    account: string | null,
    { chapter = "c1", optedOut = false } = {},
  ) => recorder.connect({ account, chapter, optedOut, post });
  return {
    recorder,
    disk,
    posts,
    post,
    onBroken,
    connect,
    answers: (status: number | null) => (answer = status),
    sent: (): ClientRow[] => posts.flatMap(({ rows }) => rows),
    /** What an app started now would find. */
    saved: (): ClientRow[] =>
      [...disk]
        .filter(([key]) => key.startsWith("frapp-rows:"))
        .flatMap(([, text]) => JSON.parse(text) as ClientRow[]),
  };
}

let requests = 0;
const call = (
  name: string,
  more: Partial<StartedCall> = {},
): StartedCall & { requestId: string } => ({
  method: name.split(" ")[0],
  read: name.startsWith("GET "),
  route: name.split(" ")[1],
  requestId: `req_${++requests}`,
  chapterId: "c1",
  waitedMs: 0,
  ...more,
});
const SAVE = "POST /v1/tasks";
const READ = "GET /v1/tasks";
const SEND = "POST /v1/channels/{id}/messages";
const names = (rows: readonly ClientRow[]) =>
  rows.map(({ name, outcome }) => [name, outcome]);
const MINUTE = 60_000;
/** Longer than any wait between two posts. */
const LATER = 5 * MINUTE;
/** And than the longest a quiet row waits. */
const QUIET_LATER = 11 * MINUTE;
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  ids = 0;
  requests = 0;
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe("the calls an app makes", () => {
  it("leaves a row for every write, and for a read that failed, was refused or took over a second", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const ends = [
      [SAVE, "ok", 5],
      [READ, "ok", 900],
      [READ, "ok", 1_100],
      [READ, "refused", 5],
      [READ, "timed_out", 5],
      [READ, "abandoned", 900],
      [READ, "abandoned", 1_100],
      [SAVE, "abandoned", 5],
    ] as const;
    for (const [name, outcome, ms] of ends) {
      const ended = recorder.call(call(name));
      await after(ms);
      ended({ outcome });
      // Told twice is still one ending.
      ended({ outcome: "failed" });
    }
    await after(LATER);
    expect(sent().map(({ name, outcome, ms }) => [name, outcome, ms])).toEqual([
      [SAVE, "ok", 5],
      [READ, "ok", 1_100],
      [READ, "refused", 5],
      [READ, "timed_out", 5],
      [READ, "abandoned", 1_100],
      [SAVE, "abandoned", 5],
    ]);
  });

  it("says who, where and which build, by the id the API's own row has", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    recorder.call(call(SAVE))({ outcome: "refused", code: "task.closed" });
    await after(LATER);
    expect(sent()[0]).toEqual({
      id: expect.any(String) as string,
      at: NOW.toISOString(),
      kind: "act",
      name: SAVE,
      outcome: "refused",
      code: "task.closed",
      ms: 0,
      chapter: "c1",
      request_id: "req_1",
      target: undefined,
      screen: "tasks",
      facts: undefined,
      visit: recorder.visit(),
      seq: 1,
      version: "1.2.0",
      update_id: "0a1b2c3d",
    });
    expect(recorder.visit()).toMatch(/^v[0-9a-f]{16}$/);
  });

  it("counts what a call waited before it went", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.call(call(READ, { waitedMs: 1_500 }))({ outcome: "ok" });
    await after(LATER);
    expect(sent()[0].ms).toBe(1_500);
  });

  it("leaves none for its own post, a probe, an event or the waitlist", async () => {
    const { recorder, connect, post } = device();
    connect("a");
    for (const name of [
      "POST /v1/rows",
      "GET /health",
      "POST /v1/analytics/events",
      "POST /v1/waitlist",
    ]) {
      recorder.call(call(name))({ outcome: "failed" });
    }
    await after(LATER);
    expect(post).not.toHaveBeenCalled();
  });

  it("numbers the different things written to, and never says which", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const DO = "PATCH /v1/tasks/{id}";
    for (const id of ["task-1", "task-2", "task-1"]) {
      recorder.call(call(DO, { path: { id }, body: { title: "Buy ice" } }))({
        outcome: "ok",
      });
    }
    recorder.call(call(SAVE))({ outcome: "ok" });
    await after(LATER);
    expect(sent().map(({ target }) => target)).toEqual([1, 2, 1, undefined]);
    expect(JSON.stringify(sent())).not.toMatch(/task-1|ice/);
  });
});

describe("still waiting", () => {
  it.each([
    [SAVE, 10_000],
    [READ, 10_000],
    [SEND, 3_000],
  ])(
    "says so once for %s after %i ms, and then how it ended",
    async (name, ms) => {
      const { recorder, connect, saved, sent } = device();
      connect("a");
      // What it waited before it went counts too.
      const ended = recorder.call(call(name, { waitedMs: 500 }));
      await after(ms - 501);
      expect(saved()).toEqual([]);
      await after(1);
      await after(200);
      expect(saved()).toMatchObject([
        { name, outcome: "waiting", ms, request_id: "req_1" },
      ]);
      await after(8_000);
      ended({ outcome: "ok" });
      await after(30_000);
      // On the disk too, or an app that dies now leaves it waiting for good.
      expect(saved().at(-1)).toMatchObject({ name, outcome: "ok" });
      await after(LATER);
      expect(sent()).toMatchObject([
        { outcome: "waiting" },
        { outcome: "ok", ms: ms + 8_200, request_id: "req_1" },
      ]);
      expect(sent()[1].facts).toBeUndefined();
    },
  );

  it("says so as the app leaves the front, on disk at once, and marks the time away", async () => {
    const { recorder, connect, saved, sent, answers } = device();
    answers(null);
    connect("a");
    const ended = recorder.call(call(SAVE));
    recorder.away();
    recorder.away();
    await after(0);
    expect(saved()).toMatchObject([
      { outcome: "waiting", facts: { away: true } },
    ]);
    recorder.back();
    ended({ outcome: "ok" });
    recorder.call(call(SAVE))({ outcome: "ok" });
    const before = sent().length;
    answers(204);
    await after(LATER);
    expect(
      sent()
        .slice(before)
        .map(({ outcome, facts }) => [outcome, facts]),
    ).toEqual([
      ["waiting", { away: true }],
      ["ok", { away: true }],
      ["ok", undefined],
    ]);
  });

  it("says a closing page's calls were left, not that they failed", async () => {
    const { recorder, connect, saved, answers } = device();
    answers(null);
    connect("a");
    const open = [SAVE, READ].map((name) => recorder.call(call(name)));
    await after(2_000);
    // Quick so far, so nobody waited for it.
    open.push(recorder.call(call("GET /v1/events")));
    // What a browser does: fails them all, then tells the page it is going.
    for (const ended of open) ended({ outcome: "failed", code: "TypeError" });
    // A read whose batch just failed, on its way by itself.
    recorder.call(call("GET /v1/members", { waitedMs: 2_000 }));
    recorder.away();
    // The page is gone: what it promised still settles, no timer runs again.
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
    expect(names(saved())).toEqual([
      [SAVE, "waiting"],
      [READ, "waiting"],
    ]);
    // Nor did a row get lost, which a gap would say.
    expect(saved().map(({ seq }) => seq)).toEqual([1, 2]);
  });

  it("watches an upload the same way, and leaves a quick failure to `upload-failed`", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.upload()({ outcome: "ok" });
    recorder.upload()({ outcome: "abandoned" });
    recorder.upload()({ outcome: "failed" });
    const ended = recorder.upload();
    await after(10_000);
    ended({ outcome: "failed" });
    await after(LATER);
    expect(names(sent())).toEqual([
      ["upload", "ok"],
      ["upload", "abandoned"],
      ["upload", "waiting"],
      ["upload", "failed"],
    ]);
    const [quick, , waiting, late] = sent().map((row) => row.request_id);
    expect(quick).toMatch(/^req_/);
    expect(late).toBe(waiting);
    expect(late).not.toBe(quick);
  });
});

describe("the screens", () => {
  it("says which, from where and how long until its content, or that it was left", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    await after(300);
    recorder.screenShown();
    recorder.screenShown();
    recorder.screenOpened("tasks/[id]", 120);
    await after(80);
    recorder.screenOpened("events", 0);
    await after(50);
    recorder.away();
    await after(LATER);
    expect(
      sent().map(({ kind, name, screen, outcome, ms }) => [
        kind,
        name,
        screen,
        outcome,
        ms,
      ]),
    ).toEqual([
      ["screen", "tasks", undefined, "ok", 300],
      ["screen", "tasks/[id]", "tasks", "abandoned", 200],
      ["screen", "events", "tasks/[id]", "abandoned", 50],
    ]);
  });
});

/** What the device recorded, in order: what is quiet leaves it later, alone. */
async function recorded({
  recorder,
  saved,
  answers,
}: ReturnType<typeof device>) {
  answers(null);
  recorder.away();
  await after(0);
  return saved();
}

describe("a quiet feature", () => {
  it("says no more than what, how and in which chapter, and leaves no gap in the order", async () => {
    const here = device();
    const { recorder, connect } = here;
    connect("a");
    const save = () => recorder.call(call(SAVE))({ outcome: "ok" });
    save();
    recorder.call(call("POST /v1/chat/reports", { path: { id: "m" } }))({
      outcome: "refused",
      code: "chat.reported",
    });
    recorder.call(
      call("PUT /v1/events/{eventId}/attendance/marks/{userId}", {
        path: { eventId: "e", userId: "u" },
        body: { status: "EXCUSED" },
      }),
    )({ outcome: "ok" });
    recorder.uiEvent("sheet-opened", {
      sheet: "Report message",
      route: "chat",
    });
    recorder.fact("message-reported", { reason: "spam" });
    recorder.screenOpened("rush", 0);
    recorder.screenShown();
    save();
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    save();
    const rows = await recorded(here);

    const quiet = rows.filter((row) => row.quiet);
    for (const row of quiet) {
      expect(Object.keys(JSON.parse(JSON.stringify(row)) as object)).toEqual(
        expect.arrayContaining([
          "id",
          "at",
          "kind",
          "name",
          "chapter",
          "quiet",
        ]),
      );
      expect(row).not.toHaveProperty("seq");
      expect(row).not.toHaveProperty("visit");
      expect(row).not.toHaveProperty("facts");
      expect(row).not.toHaveProperty("request_id");
      expect(row).not.toHaveProperty("screen");
    }
    expect(names(quiet)).toEqual([
      ["POST /v1/chat/reports", "refused"],
      ["PUT /v1/events/{eventId}/attendance/marks/{userId}", "ok"],
      ["sheet-opened", undefined],
      ["message-reported", undefined],
      ["rush", "ok"],
      // Whatever is done on one of its screens.
      [SAVE, "ok"],
    ]);
    const named = rows.filter((row) => !row.quiet);
    expect(named.map(({ seq }) => seq)).toEqual([1, 2, 3]);
    // Nor does the next screen say it was opened from there.
    expect(named[1]).toMatchObject({ name: "tasks" });
    expect(named[1]).not.toHaveProperty("screen");
  });

  it("asks from its screen under no visit, so the API's row says no more", () => {
    const { recorder, connect } = device();
    connect("a");
    const visit = recorder.visit();
    recorder.screenOpened("rush", 0);
    expect(recorder.visit()).toBe("quiet");
    recorder.screenOpened("tasks", 0);
    expect(recorder.visit()).toBe(visit);
  });

  it("leaves nothing for a screen that is only come back to", async () => {
    const here = device();
    here.connect("a");
    for (const name of ["events", "events/[id]/excuses", "events", "tasks"]) {
      here.recorder.screenOpened(name, 0);
      here.recorder.screenShown();
    }
    const named = (await recorded(here)).filter((row) => !row.quiet);
    // One that said it was opened from itself would tell where they had been.
    expect(named.map(({ name, screen }) => [name, screen])).toEqual([
      ["events", undefined],
      ["tasks", "events"],
    ]);
  });

  it("doesn't say how the menu that offers it was closed", async () => {
    const here = device();
    here.connect("a");
    for (const sheet of ["Message actions", "New task"]) {
      here.recorder.uiEvent("sheet-closed", { sheet, how: "app" });
    }
    expect((await recorded(here)).map(({ facts }) => facts)).toEqual([
      { sheet: "Message-actions" },
      { sheet: "New-task", how: "app" },
    ]);
  });

  it("goes by itself, minutes later, and never as the app is left or signed out of", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { recorder, connect, posts } = device();
    const quiet = () =>
      posts.map(({ rows }) => rows.map((row) => row.quiet === true));
    connect("a");
    recorder.call(call(SAVE))({ outcome: "ok" });
    recorder.call(call("POST /v1/chat/reports"))({ outcome: "ok" });
    recorder.away();
    recorder.back();
    await after(6 * MINUTE - 1);
    expect(quiet()).toEqual([[false]]);
    await after(1);
    expect(quiet()).toEqual([[false], [true]]);

    recorder.fact("a-step", {});
    recorder.call(call("POST /v1/chat/reports"))({ outcome: "ok" });
    const done = recorder.signOut();
    await after(0);
    await done;
    await after(QUIET_LATER);
    expect(quiet()).toEqual([[false], [true], [false]]);
  });

  it("doesn't go in the moment a sleeping phone wakes, with everything else", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { recorder, connect, posts } = device();
    connect("a");
    recorder.call(call("POST /v1/chat/reports"))({ outcome: "ok" });
    // The clock went on and the timers didn't.
    vi.setSystemTime(+NOW + 3 * 60 * MINUTE);
    await after(MINUTE);
    expect(posts).toEqual([]);
    await after(MINUTE);
    expect(posts).toHaveLength(1);
  });

  it("keeps what is shown over its sheet quiet, whatever that is called", async () => {
    const here = device();
    const { recorder, connect } = here;
    connect("a");
    const sheet = (what: "opened" | "closed", name: string) =>
      recorder.uiEvent(`sheet-${what}`, { sheet: name });
    recorder.screenOpened("chat/channel", 0);
    recorder.screenShown();
    sheet("opened", "Report message");
    sheet("opened", "picker: name");
    recorder.uiEvent("toast-shown", { toast: "No connection" });
    // The page took both away at once, the outer one first.
    sheet("closed", "Report message");
    sheet("closed", "picker: name");
    sheet("opened", "picker: name");
    sheet("opened", "Report message");
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    sheet("opened", "picker: name");
    const rows = await recorded(here);
    expect(rows.map(({ name, quiet }) => [name, quiet])).toEqual([
      ["chat/channel", undefined],
      ["sheet-opened", true],
      ["sheet-opened", true],
      ["toast-shown", true],
      ["sheet-closed", true],
      ["sheet-closed", true],
      ["sheet-opened", undefined],
      ["sheet-opened", true],
      ["tasks", undefined],
      ["sheet-opened", undefined],
    ]);
  });

  it("keeps its error card quiet too", async () => {
    const here = device();
    const { recorder, connect } = here;
    connect("a");
    const report = call("POST /v1/chat/reports");
    recorder.call(report)({ outcome: "refused" });
    const card = { kind: "shown", name: "error-card" } as const;
    recorder.add({ ...card, request_id: report.requestId });
    recorder.add({ ...card, request_id: "req_other" });
    const rows = await recorded(here);
    expect(rows.map(({ quiet, seq }) => [quiet, seq])).toEqual([
      [true, undefined],
      [true, undefined],
      [undefined, 1],
    ]);
  });
});

describe("what the app shows", () => {
  it("writes an interface event's own words as ones a row can hold", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.uiEvent("toast-shown", {
      toast: "Couldn't save. Bob closed this task.",
      tone: "failed",
    });
    recorder.uiEvent("upload-failed", { kind: "network", code: "TypeError" });
    recorder.uiEvent("copied", { target: "Copy link", ok: true });
    await after(LATER);
    expect(
      sent().map(({ kind, name, outcome, code, facts }) => [
        kind,
        name,
        outcome,
        code,
        facts,
      ]),
    ).toEqual([
      [
        "shown",
        "toast-shown",
        undefined,
        undefined,
        { toast: "Couldnt-save", tone: "failed" },
      ],
      ["shown", "upload-failed", "failed", "TypeError", { kind: "network" }],
      ["shown", "copied", "ok", undefined, { target: "Copy-link" }],
    ]);
  });
});

describe("sending", () => {
  const add = (recorder: Recorder, count: number) => {
    for (let n = 0; n < count; n += 1) recorder.fact("a-step", { n });
  };

  it("sends fifty at a time, at most once a minute, with the device's clock", async () => {
    const { recorder, connect, posts } = device();
    connect("a");
    add(recorder, 120);
    await after(MINUTE - 1);
    expect(posts).toHaveLength(0);
    await after(1);
    expect(posts.map(({ rows }) => rows.length)).toEqual([50]);
    await after(2 * MINUTE);
    expect(posts.map(({ rows }) => rows.length)).toEqual([50, 50, 20]);
    expect(posts[0]).toMatchObject({
      account: "a",
      sent_at: new Date(+NOW + MINUTE).toISOString(),
    });
    await after(LATER);
    expect(posts).toHaveLength(3);
  });

  it("waits the rest of the minute after what it sent as the app was left", async () => {
    const { recorder, connect, posts } = device();
    connect("a");
    add(recorder, 1);
    await after(MINUTE - 1_000);
    recorder.away();
    recorder.back();
    add(recorder, 1);
    await after(MINUTE - 1);
    expect(posts).toHaveLength(1);
    await after(1);
    expect(posts).toHaveLength(2);
  });

  it.each([null, 401, 404, 408, 409, 429, 500, 503])(
    "keeps the rows on %s, and asks half as often each time, up to five minutes",
    async (status) => {
      const { recorder, connect, posts, answers, saved } = device();
      answers(status);
      connect("a");
      add(recorder, 1);
      const at: number[] = [];
      for (let minute = 1; minute <= 20; minute += 1) {
        const before = posts.length;
        await after(MINUTE);
        if (posts.length > before) at.push(minute);
      }
      expect(at).toEqual([1, 3, 7, 12, 17]);
      expect(saved()).toHaveLength(1);
      answers(204);
      await after(LATER);
      expect(posts.at(-1)?.rows).toHaveLength(1);
      expect(saved()).toEqual([]);
    },
  );

  it.each([400, 403])("lets the rows go on %i", async (status) => {
    const { recorder, connect, posts, answers, saved } = device();
    answers(status);
    connect("a");
    add(recorder, 1);
    await after(LATER);
    expect(posts).toHaveLength(1);
    expect(saved()).toEqual([]);
  });

  it("halves a batch that is too long, lets go of a row that is too long by itself, and finds its size again", async () => {
    const { recorder, connect, posts, answers } = device();
    answers(413);
    connect("a");
    add(recorder, 8);
    await after(MINUTE);
    expect(posts.map(({ rows }) => rows.length)).toEqual([8, 4, 2, 1]);
    answers(204);
    await after(LATER);
    expect(
      posts.slice(4).map(({ rows }) => rows.map(({ facts }) => facts?.n)),
    ).toEqual([[1, 2], [3, 4, 5, 6], [7]]);
  });

  it("keeps what the member did when it has no room for all of it", async () => {
    const { recorder, connect, answers, saved } = device();
    answers(null);
    connect("a");
    recorder.call(call(SAVE))({ outcome: "failed" });
    // An open app asks again and again while the API is away.
    for (let n = 0; n < 600; n += 1) {
      recorder.call(call(READ))({ outcome: "failed" });
    }
    await after(200);
    expect(saved()).toHaveLength(500);
    expect(saved()[0].name).toBe(SAVE);
  });

  it("keeps five hundred rows, for seven days", async () => {
    const { recorder, connect, answers, saved, sent } = device();
    answers(null);
    connect("a");
    add(recorder, 510);
    recorder.away();
    await after(0);
    expect(saved()).toHaveLength(500);
    expect(saved()[0].facts).toEqual({ n: 10 });

    await after(7 * DAY);
    answers(204);
    const before = sent().length;
    add(recorder, 1);
    await after(LATER);
    expect(sent().slice(before)).toMatchObject([{ facts: { n: 0 } }]);
  });

  it("writes to the disk on a failure, on waiting and on leaving, not on every row", async () => {
    const { recorder, connect, disk, saved } = device();
    connect("a");
    await after(0);
    const writes = vi.spyOn(disk, "set");
    add(recorder, 3);
    recorder.call(call(SAVE))({ outcome: "ok" });
    await after(5_000);
    expect(writes).not.toHaveBeenCalled();
    const fail = () => {
      for (let n = 0; n < 30; n += 1) {
        recorder.call(call(READ))({ outcome: "failed" });
      }
    };
    fail();
    await after(200);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(saved()).toHaveLength(34);
    // An outage is one failure after another: the next write waits for more.
    fail();
    await after(29_999);
    expect(writes).toHaveBeenCalledTimes(1);
    await after(1);
    expect(writes).toHaveBeenCalledTimes(2);
    expect(saved()).toHaveLength(64);
  });
});

describe("whose rows they are", () => {
  it("takes up what an app that died left on the disk", async () => {
    const before = device();
    before.answers(null);
    before.connect("a");
    before.recorder.call(call(SAVE));
    before.recorder.away();
    await after(0);
    vi.clearAllTimers();

    const now = device(before.disk);
    now.connect("a");
    await after(LATER);
    expect(names(now.sent())).toEqual([[SAVE, "waiting"]]);
    expect([...now.disk.keys()]).toEqual([]);
  });

  it("never sends one account's rows as another, and keeps them for their own", async () => {
    const { recorder, connect, posts, answers, saved } = device();
    answers(null);
    connect("a");
    recorder.fact("of-a", {});
    // Its session ended some other way.
    connect(null);
    recorder.fact("of-nobody", {});
    answers(204);
    connect("b");
    recorder.fact("of-b", {});
    await after(LATER);
    expect(posts.map(({ account, rows }) => [account, rows[0].name])).toEqual([
      ["b", "of-b"],
    ]);
    expect(saved().map(({ name }) => name)).toEqual(["of-a"]);
    connect("a");
    await after(LATER);
    expect(posts.at(-1)).toMatchObject({
      account: "a",
      rows: [{ name: "of-a" }],
    });
  });

  it("keeps the rows of a post that came back after the account changed", async () => {
    const { recorder, connect, post, saved } = device();
    let answer: (status: number) => void = () => {};
    vi.mocked(post).mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    connect("a");
    recorder.fact("of-a", {});
    await after(MINUTE);
    connect("b");
    recorder.fact("of-b", {});
    answer(204);
    await after(0);
    recorder.away();
    await after(0);
    expect(
      saved()
        .map(({ name }) => name)
        .sort(),
    ).toEqual(["of-a", "of-b"]);
  });

  it("starts a visit of its own for the next account, which nothing leads back from", async () => {
    const { recorder, connect, sent, saved } = device();
    const DO = "PATCH /v1/tasks/{id}";
    const save = (id: string) =>
      recorder.call(call(DO, { path: { id } }))({ outcome: "ok" });
    connect("a");
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    save("task-1");
    const visit = recorder.visit();
    const [saving, uploading] = [recorder.call(call(SAVE)), recorder.upload()];
    const done = recorder.signOut();
    await after(0);
    await done;
    const ofA = sent();
    connect("b");
    expect(recorder.visit()).not.toBe(visit);
    // What the first one began ends now, under the second one's sign-in.
    saving({ outcome: "failed" });
    uploading({ outcome: "failed" });
    save("task-2");
    recorder.screenOpened("events", 0);
    recorder.away();
    await after(LATER);
    const ofB = sent().slice(ofA.length);
    expect(ofA.every((row) => row.visit === visit)).toBe(true);
    expect(
      ofB.map(({ name, seq, target, screen }) => [name, seq, target, screen]),
    ).toEqual([
      [DO, 1, 1, undefined],
      ["events", 2, undefined, undefined],
    ]);
    expect(saved()).toEqual([]);
  });

  it("starts one too when a session ended by itself", () => {
    const { recorder, connect } = device();
    const early = recorder.visit();
    connect("a");
    // Whoever signed in is who opened the app.
    expect(recorder.visit()).toBe(early);
    connect("b");
    expect(recorder.visit()).not.toBe(early);
  });

  it("keeps what came before the session was read for whoever it is", async () => {
    const { recorder, connect, sent } = device();
    recorder.fact("early", {});
    connect(null, { chapter: "" });
    recorder.fact("early-too", {});
    connect("a");
    await after(LATER);
    expect(sent().map(({ name }) => name)).toEqual(["early", "early-too"]);
  });

  it("drops the rows of a chapter that turned recording off, the ones on the disk too", async () => {
    const before = device();
    before.answers(null);
    before.connect("a");
    before.recorder.fact("before-it-was-off", {});
    before.connect("a", { chapter: "c2" });
    before.recorder.fact("elsewhere", {});
    before.recorder.away();
    await after(0);

    const { recorder, connect, sent } = device(before.disk);
    connect("a", { optedOut: true });
    recorder.fact("unwanted", {});
    await after(LATER);
    expect(sent().map(({ name }) => name)).toEqual(["elsewhere"]);
  });
});

describe("signing out", () => {
  it("sends what is left, then wipes it, for this account and no other", async () => {
    const { recorder, connect, disk, sent } = device();
    disk.set("frapp-rows:b:1", JSON.stringify([{ at: NOW.toISOString() }]));
    disk.set("something-else", "1");
    connect("a");
    recorder.call(call(SAVE))({ outcome: "failed" });
    await after(200);
    const done = recorder.signOut();
    await after(0);
    await done;
    expect(names(sent())).toEqual([[SAVE, "failed"]]);
    expect([...disk.keys()].filter((key) => key.includes(":a:"))).toEqual([]);
    expect([...disk.keys()]).toEqual(
      expect.arrayContaining(["frapp-rows:b:1", "something-else"]),
    );
    // The app is still signed in as them until its session is gone.
    connect("a");
    recorder.fact("too-late", {});
    connect(null);
    await after(LATER);
    expect(sent()).toHaveLength(1);
    connect("a");
    recorder.fact("back-again", {});
    await after(LATER);
    expect(sent()).toHaveLength(2);
  });

  it("goes on in a new visit when the sign-out failed and they are still here", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.fact("before", {});
    const done = recorder.signOut();
    await after(0);
    await done;
    connect("a", { chapter: "c2" });
    recorder.stayed();
    recorder.uiEvent("toast-shown", { toast: "sign-out-failed" });
    await after(LATER);
    const [before, toast] = sent();
    expect(toast).toMatchObject({ name: "toast-shown", chapter: "c2", seq: 1 });
    expect(toast.visit).not.toBe(before.visit);
  });

  it("waits half a second at most, and wipes what didn't go", async () => {
    const { recorder, connect, post, saved } = device();
    vi.mocked(post).mockImplementation(() => new Promise(() => {}));
    connect("a");
    recorder.call(call(SAVE))({ outcome: "failed" });
    await after(200);
    expect(saved()).toHaveLength(1);
    let left = false;
    void recorder.signOut().then(() => (left = true));
    await after(499);
    expect(left).toBe(false);
    await after(1);
    expect(left).toBe(true);
    expect(saved()).toEqual([]);
  });

  it("keeps the rows of a session the API refused: they say how it ended", async () => {
    const { recorder, connect, answers, saved } = device();
    answers(401);
    connect("a");
    recorder.fact("the-last-step", {});
    const done = recorder.signOut();
    await after(0);
    await done;
    expect(saved().map(({ name }) => name)).toEqual(["the-last-step"]);
  });

  it("wipes the rows of the browser's other tabs", async () => {
    const one = device();
    const other = device(one.disk);
    other.answers(null);
    one.connect("a");
    other.connect("a");
    await after(0);
    other.recorder.fact("in-the-other-tab", {});
    const done = one.recorder.signOut();
    await after(0);
    await done;
    // That tab hears of it only now.
    other.connect(null);
    await after(0);
    expect(one.saved()).toEqual([]);
  });
});

it("forgets a deleted account at once, and sends nothing more of it", async () => {
  const { recorder, disk, connect, answers, posts } = device();
  answers(503);
  connect("a");
  recorder.call(call(SAVE))({ outcome: "failed" });
  recorder.away();
  await after(200);
  const sent = posts.length;
  recorder.accountDeleted();
  // The app signs out next, with a session that is gone.
  answers(401);
  await recorder.signOut();
  recorder.fact("too-late", {});
  await after(LATER);
  expect([...disk.keys()].filter((key) => key.includes(":a:"))).toEqual([]);
  expect(posts).toHaveLength(sent);
});

describe("a recorder that breaks", () => {
  /** Every way in that could throw, and one that answers with another. */
  const ways: Record<string, (recorder: Recorder) => unknown> = {
    add: (r) => r.add({ kind: "shown", name: "x" }),
    uiEvent: (r) => r.uiEvent("toast-shown", { toast: "x" }),
    fact: (r) => r.fact("x", {}),
    call: (r) => r.call(call(SAVE))({ outcome: "ok" }),
    upload: (r) => {
      const ended = r.upload();
      r.away();
      ended({ outcome: "ok" });
    },
    screenOpened: (r) => {
      r.screenOpened("chat", 0);
      r.screenOpened("tasks", 0);
    },
    screenShown: (r) => {
      r.screenOpened("chat", 0);
      r.screenShown();
    },
    away: (r) => {
      r.screenOpened("chat", 0);
      r.away();
    },
    connect: (r) =>
      r.connect({
        account: "a",
        chapter: "c",
        optedOut: false,
        post: async () => null,
      }),
    signOut: (r) => r.signOut(),
    stayed: (r) => {
      ways.connect(r);
      r.stayed();
    },
    accountDeleted: (r) => r.accountDeleted(),
  };

  it("has a case here for every way in", () => {
    const { recorder } = device();
    const functions = Object.entries(recorder).filter(
      ([, value]) => typeof value === "function",
    );
    expect(functions.map(([name]) => name).sort()).toEqual(
      // Two read or set a word, and hold nothing that could throw.
      [...Object.keys(ways), "back", "visit"].sort(),
    );
  });

  it.each(Object.keys(ways))(
    "keeps what %s throws to itself, and tells once",
    async (way) => {
      const thrown = new Error("broken");
      const breaks = () => {
        throw thrown;
      };
      const onBroken = vi.fn(breaks);
      let working = true;
      const recorder = createRecorder({
        store: {
          getAllKeys: breaks,
          getItem: breaks,
          setItem: breaks,
          removeItem: breaks,
        },
        newId: () =>
          working ? "0c000000-0000-4000-8000-000000000001" : breaks(),
        onBroken,
      });
      if (way === "signOut" || way === "accountDeleted") ways.connect(recorder);
      working = false;
      expect(() => ways[way](recorder)).not.toThrow();
      expect(() => ways[way](recorder)).not.toThrow();
      await after(LATER);
      expect(onBroken).toHaveBeenCalledTimes(1);
      expect(onBroken).toHaveBeenCalledWith(thrown);
    },
  );

  it("keeps recording when the disk is full or refused", async () => {
    const { recorder, disk, connect, sent, onBroken } = device();
    vi.spyOn(disk, "set").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    connect("a");
    recorder.call(call(SAVE))({ outcome: "refused" });
    recorder.away();
    await after(LATER);
    expect(names(sent())).toEqual([[SAVE, "refused"]]);
    expect(onBroken).not.toHaveBeenCalled();
  });
});
