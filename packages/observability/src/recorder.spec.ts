import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PressedNotification } from "./notification-open";
import {
  createRecorder,
  type Ending,
  type PostRows,
  type Recorder,
  type RowsPost,
  type StartedCall,
} from "./recorder";
import type { ClientRow } from "./row";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

let ids = 0;
/**
 * A device: what is on its disk, what the API was sent, and what it answers.
 * Its app started `startedAgo` before now (-2000: two seconds ago).
 */
function device(disk = new Map<string, string>(), startedAgo = 0) {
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
    startedAt: performance.now() + startedAgo,
    onBroken,
  });
  const connect = (
    account: string | null | undefined,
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
      // Nor one still going as the app leaves the front, or that failed with it.
      const ended = recorder.call(call(name));
      recorder.away();
      ended({ outcome: "failed", error: new TypeError("Failed to fetch") });
      recorder.back();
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

  it("counts a message as a thing of its own, so the next one doesn't stand for it", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const SEND = "POST /v1/channels/{id}/messages";
    for (const mine of ["m-1", "m-2", "m-1"]) {
      recorder.call(
        call(SEND, {
          path: { id: "chat-1" },
          body: { content: "On my way", client_message_id: mine },
        }),
      )({ outcome: "ok" });
    }
    // A card shared again carries another such id, and is still the same event.
    for (const mine of ["m-3", "m-4"]) {
      recorder.call(
        call("POST /v1/events/{id}/share", {
          path: { id: "event-1" },
          body: { client_message_id: mine },
        }),
      )({ outcome: "ok" });
    }
    await after(LATER);
    expect(sent().map(({ target }) => target)).toEqual([1, 2, 1, 3, 3]);
    expect(JSON.stringify(sent())).not.toMatch(/chat-1|event-1|m-\d|way/);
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

  it("knows by its error whether a call ran while the app was away, or as it left", async () => {
    const { recorder, connect } = device();
    connect("a");
    /** Whether the app was away for a read that fails after `meanwhile`. */
    const away = async (
      meanwhile: () => void,
      then?: () => void,
      name = READ,
    ) => {
      const error = new TypeError("Failed to fetch");
      const ended = recorder.call(call(name));
      await after(1);
      meanwhile();
      ended({ outcome: "failed", error });
      then?.();
      await after(1);
      recorder.back();
      return recorder.wasAway(error);
    };
    const nothing = () => undefined;
    expect(await away(nothing)).toBe(false);
    expect(await away(recorder.away)).toBe(true);
    expect(
      await away(() => {
        recorder.away();
        recorder.back();
      }),
    ).toBe(true);
    expect(await away(nothing, recorder.away)).toBe(true);
    // One that leaves no row is known too.
    const EVENT = "POST /v1/analytics/events";
    expect(await away(nothing, undefined, EVENT)).toBe(false);
    expect(await away(recorder.away, undefined, EVENT)).toBe(true);
    recorder.away();
    expect(await away(recorder.back)).toBe(true);
    expect(recorder.wasAway(undefined)).toBe(false);
  });

  it("says that there was no connection when the device hears so just after the failure", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const fails = (ended: (ending: Ending) => void, code?: string) =>
      ended(
        code
          ? { outcome: "failed", code }
          : { outcome: "failed", error: new TypeError("Failed to fetch") },
      );
    fails(recorder.call(call(SAVE)));
    recorder.uiEvent("upload-failed", { kind: "network" });
    // Our server's answer, so it was there.
    fails(recorder.call(call("PATCH /v1/tasks/{id}")), "500");
    await after(40);
    recorder.online(false);
    recorder.online(true);
    await after(2_000);
    fails(recorder.call(call(READ)));
    await after(2_000);
    recorder.online(false);
    await after(LATER);
    expect(
      sent().map(({ name, facts, seq }) => [name, facts?.offline, seq]),
    ).toEqual([
      ["PATCH /v1/tasks/{id}", undefined, 1],
      [SAVE, true, 2],
      ["upload-failed", true, 3],
      // It went two seconds later, for a reason of its own.
      [READ, undefined, 4],
    ]);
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

  /** What the `upload-failed` rows say. */
  const failures = (rows: readonly ClientRow[]) =>
    rows
      .filter(({ name }) => name === "upload-failed")
      .map(({ facts }) => facts);

  it.each([
    ["the file itself", "upload"],
    ["the ask for its link", "call"],
    ["what the phone's own uploader sends", "byThePhone"],
  ])(
    "says on `upload-failed` that %s had no connection, or was left",
    async (_what, how) => {
      const { recorder, connect, sent } = device();
      connect("a");
      const failing = async (during: () => void) => {
        const ended =
          how === "call"
            ? recorder.call(call("POST /v1/channels/{id}/upload-urls"))
            : recorder.upload(how === "byThePhone");
        during();
        const error = new TypeError("Network request failed");
        ended({ outcome: "failed", error });
        await after(1);
        return error;
      };
      const tell = (error?: Error) =>
        recorder.uiEvent("upload-failed", { kind: "network" }, error);
      const unconnected = await failing(() => {
        recorder.online(false);
        recorder.online(true);
      });
      const left = await failing(() => {
        recorder.away();
        recorder.back();
      });
      // Every file of a pick fails with the one ask for their links.
      for (const error of [unconnected, left, unconnected]) tell(error);
      tell(await failing(() => undefined));
      // A pick that failed before there was a file to send.
      tell(new Error("The picker threw"));
      tell();
      await after(LATER);
      expect(failures(sent())).toEqual([
        { kind: "network", offline: true },
        { kind: "network", away: true },
        { kind: "network", offline: true },
        { kind: "network" },
        { kind: "network" },
        { kind: "network" },
      ]);
    },
  );

  it("leaves nothing of what the phone's own uploader sends, which goes on without the app", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const ends = ["ok", "failed"].map((outcome) => {
      const ended = recorder.upload(true);
      return () => ended({ outcome: outcome as "ok" | "failed" });
    });
    await after(11_000);
    recorder.away();
    for (const end of ends) end();
    await after(LATER);
    expect(sent()).toEqual([]);
  });

  it("doesn't say that a file failed when the page was closed on it", async () => {
    const { recorder, connect, saved, answers } = device();
    answers(null);
    connect("a");
    const ended = recorder.upload();
    const error = new TypeError("Failed to fetch");
    ended({ outcome: "failed", error });
    recorder.uiEvent("upload-failed", { kind: "network" }, error);
    recorder.away();
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
    expect(names(saved())).toEqual([["upload", "waiting"]]);
    expect(saved().map(({ seq }) => seq)).toEqual([1]);
  });
});

const whole = ({ name, screen, outcome, ms }: ClientRow) => [
  name,
  screen,
  outcome,
  ms,
];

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
    recorder.screenOpened("events", 50);
    await after(LATER);
    expect(sent().map(whole)).toEqual([
      ["tasks", undefined, "ok", 300],
      ["tasks/[id]", "tasks", "abandoned", 200],
      ["events", "tasks/[id]", "waiting", 10_000],
    ]);
  });

  it("says nothing of one the app went on from by itself: nobody went there, and nobody left it", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("sign-in", 0);
    recorder.screenShown();
    // The same press opened both.
    recorder.screenOpened("welcome", 400);
    await after(200);
    recorder.screenOpened("home", 600);
    await after(100);
    // And one long after any press.
    recorder.screenOpened("channel", 0);
    await after(300);
    recorder.screenShown();
    // Somebody who answers a notification leaves what they were waiting for.
    recorder.screenOpened("tasks", 50);
    await after(100);
    recorder.notificationPressed(() => pushed({ was: "open" }))?.went();
    recorder.screenOpened("event", 0);
    recorder.screenShown();
    await after(LATER);
    expect(
      sent()
        .filter(({ kind }) => kind === "screen")
        .map(whole),
    ).toEqual([
      ["sign-in", undefined, "ok", 0],
      ["channel", "sign-in", "ok", 300],
      ["tasks", "channel", "abandoned", 150],
      ["event", "tasks", "ok", 0],
    ]);
  });

  it("says nothing of one the app went on from by itself to a page that loads anew", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    // One that is there keeps its row.
    recorder.goingOn();
    recorder.screenOpened("home", 0);
    await after(200);
    recorder.goingOn();
    recorder.away();
    await after(LATER);
    expect(
      sent()
        .filter(({ kind }) => kind === "screen")
        .map(({ name, outcome }) => [name, outcome]),
    ).toEqual([["tasks", "ok"]]);
  });

  it("ends one that was said to be waiting, though the app went on from it by itself", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    recorder.screenOpened("home", 100);
    await after(12_000);
    recorder.screenOpened("channel", 0);
    recorder.screenShown();
    await after(LATER);
    expect(sent().map(whole)).toEqual([
      ["tasks", undefined, "ok", 0],
      ["home", "tasks", "waiting", 10_000],
      ["home", "tasks", "abandoned", 12_100],
      ["channel", "tasks", "ok", 0],
    ]);
  });

  it("says once that one is still loading after ten seconds, with the way back to its ending", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    await after(9_999);
    // Left before that, it is no hang.
    recorder.screenOpened("events", 2_000);
    await after(7_999);
    expect(sent()).toEqual([]);
    await after(5_001);
    recorder.screenShown();
    await after(LATER);
    expect(sent().map(whole)).toEqual([
      ["tasks", undefined, "abandoned", 9_999],
      ["events", "tasks", "waiting", 10_000],
      ["events", "tasks", "ok", 15_000],
    ]);
    const [other, waiting, ending] = sent().map((row) => row.request_id);
    expect(waiting).toMatch(/^req_[0-9a-f-]{36}$/);
    expect(ending).toBe(waiting);
    expect(other).not.toBe(waiting);
  });

  it("says one was loading as the app was left, and that its end was seen by nobody", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    await after(50);
    recorder.away();
    await after(0);
    // iOS may never run the app again.
    expect(sent().map(whole)).toEqual([["tasks", undefined, "waiting", 50]]);
    await after(LATER);
    recorder.back();
    recorder.screenShown();
    await after(LATER);
    expect(sent().map(({ outcome, facts }) => [outcome, facts?.away])).toEqual([
      ["waiting", true],
      ["ok", true],
    ]);
  });

  it("says when the connection was gone for some of the wait, and so does a call", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.online(true);
    recorder.screenOpened("tasks", 0);
    const early = recorder.call(call(SAVE));
    recorder.online(false);
    const late = recorder.call(call(SAVE));
    recorder.online(true);
    early({ outcome: "ok" });
    late({ outcome: "failed", code: "TypeError" });
    recorder.screenShown();
    recorder.call(call(SAVE))({ outcome: "ok" });
    await after(LATER);
    expect(
      sent().map(({ name, outcome, facts }) => [name, outcome, facts?.offline]),
    ).toEqual([
      [SAVE, "ok", true],
      [SAVE, "failed", true],
      ["tasks", "ok", true],
      [SAVE, "ok", undefined],
    ]);
  });

  it("isn't timed before it can be seen, when it comes up behind another app", async () => {
    const { recorder, connect, sent } = device(undefined, -1_000);
    connect("a");
    recorder.away();
    // Nobody is there yet, so nobody waits for this one ...
    recorder.screenOpened("home", 0);
    await after(MINUTE);
    expect(sent()).toEqual([]);
    recorder.back();
    await after(200);
    // ... nor waited that minute for the one it goes on to.
    recorder.screenOpened("channel", 0);
    await after(11_000);
    recorder.screenShown();
    recorder.away();
    recorder.screenOpened("tasks", 0);
    recorder.screenShown();
    recorder.back();
    await after(LATER);
    expect(sent().map((row) => [...whole(row), row.facts])).toEqual([
      ["channel", undefined, "waiting", 10_000, { start: "cold" }],
      ["channel", undefined, "ok", 12_200, { start: "cold" }],
      // Its content was there before anybody was.
      ["tasks", "channel", "ok", 0, { away: true }],
    ]);
  });

  it("isn't timed while something of the phone's covers the app", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("tasks", 0);
    await after(4_000);
    recorder.covered();
    recorder.covered();
    await after(MINUTE);
    expect(sent()).toEqual([]);
    recorder.back();
    await after(5_999);
    recorder.covered();
    // One that comes up under it waits from when it can be seen.
    recorder.screenOpened("events", 1);
    await after(5_000);
    recorder.back();
    await after(9_998);
    recorder.covered();
    await after(5_000);
    recorder.screenShown();
    await after(LATER);
    expect(sent().map(whole)).toEqual([
      ["tasks", undefined, "abandoned", 9_999],
      ["events", "tasks", "ok", 9_999],
    ]);
  });

  it("is timed apart from the calls, which go on under what covers the app", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.call(call(SAVE));
    recorder.covered();
    await after(LATER);
    expect(sent()).toMatchObject([
      { name: SAVE, outcome: "waiting", ms: 10_000 },
    ]);
  });

  it("is said to be in the chapter that was known only once it had loaded", async () => {
    const { recorder, connect, sent } = device();
    recorder.screenOpened("home", 0);
    connect("a", { chapter: "c1" });
    recorder.screenShown();
    await after(LATER);
    expect(sent()).toMatchObject([{ name: "home", chapter: "c1" }]);
  });
});

describe("the first screen after a start", () => {
  const starts = (rows: readonly ClientRow[]) =>
    rows.map(({ name, outcome, ms, facts }) => [
      name,
      outcome,
      ms,
      facts?.start,
    ]);

  it("is timed from when the app says it started, and no other says so", async () => {
    const { recorder, connect, sent } = device(undefined, -2_000);
    connect("a");
    await after(500);
    // A press on the launch picture opens nothing.
    recorder.screenOpened("tasks", 100);
    await after(500);
    recorder.screenShown();
    recorder.screenOpened("events", 0);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([
      ["tasks", "ok", 3_000, "cold"],
      ["events", "ok", 0, undefined],
    ]);
  });

  it("is the one the app went on to by itself, not the one it passed", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("home", 0);
    await after(400);
    recorder.screenOpened("channel", 0);
    await after(100);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([["channel", "ok", 500, "cold"]]);
  });

  it("is told for one that somebody left, or that was said to be waiting", async () => {
    const left = device();
    left.connect("a");
    left.recorder.screenOpened("home", 0);
    await after(400);
    left.recorder.screenOpened("tasks", 100);
    left.recorder.screenShown();
    await after(LATER);
    expect(starts(left.sent())).toEqual([
      ["home", "abandoned", 400, "cold"],
      ["tasks", "ok", 100, undefined],
    ]);

    const slow = device();
    slow.connect("a");
    slow.recorder.screenOpened("home", 0);
    await after(12_000);
    slow.recorder.screenOpened("channel", 0);
    slow.recorder.screenShown();
    await after(LATER);
    expect(starts(slow.sent())).toEqual([
      ["home", "waiting", 10_000, "cold"],
      ["home", "abandoned", 12_000, "cold"],
      // Those twelve seconds are told already.
      ["channel", "ok", 0, undefined],
    ]);
  });

  it("is sign-in's when the app starts signed out, however long that takes", async () => {
    const { recorder, connect, sent } = device();
    connect(undefined, { chapter: "" });
    recorder.screenOpened("sign-in", 0);
    await after(700);
    recorder.screenShown();
    await after(3 * MINUTE);
    connect("a");
    recorder.screenOpened("home", 400);
    await after(100);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([
      ["sign-in", "ok", 700, "cold"],
      ["home", "ok", 500, undefined],
    ]);
  });

  it("goes on to the app when a screen before it passed on, though its session is read again there", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("welcome", 0);
    await after(400);
    connect(undefined, { chapter: "" });
    recorder.screenOpened("channel", 0);
    await after(100);
    connect("a");
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([["channel", "ok", 500, "cold"]]);
  });

  it("is told once when a notification that opened the app comes after it", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("home", 0);
    await after(300);
    recorder.screenShown();
    recorder.notificationPressed(() => pushed({ was: "closed" }))?.went();
    await after(200);
    recorder.screenOpened("event", 0);
    await after(100);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent().filter(({ kind }) => kind === "screen"))).toEqual([
      ["home", "ok", 300, "cold"],
      ["event", "ok", 100, undefined],
    ]);
  });

  it("belongs to the first visit", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    connect("b");
    recorder.screenOpened("home", 0);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([["home", "ok", 0, undefined]]);
  });

  it("starts as somebody first sees an app that started behind another", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.away();
    await after(MINUTE);
    recorder.back();
    await after(200);
    recorder.screenOpened("home", 0);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent())).toEqual([["home", "ok", 200, "cold"]]);
  });

  it("is timed from the notification that brought the app back", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.screenOpened("home", 0);
    recorder.screenShown();
    recorder.away();
    await after(MINUTE);
    recorder.back();
    recorder.notificationPressed(() => pushed())?.went();
    await after(700);
    recorder.screenOpened("event", 0);
    await after(100);
    recorder.screenShown();
    recorder.screenOpened("event/tab", 0);
    recorder.screenShown();
    await after(LATER);
    expect(starts(sent().filter(({ kind }) => kind === "screen"))).toEqual([
      ["home", "ok", 0, "cold"],
      ["event", "ok", 800, "back"],
      ["event/tab", "ok", 0, undefined],
    ]);
  });
});

/** A push that promises an event's screen. */
let pushes = 0;
const pushed = (
  more: Partial<PressedNotification> = {},
): PressedNotification => ({
  id: `push-${++pushes}`,
  category: "events",
  was: "behind",
  promises: ["event"],
  ...more,
});

describe("a pressed notification", () => {
  it("says its category, how the app was, what opened and after how long", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.notificationPressed(() => pushed())?.went();
    await after(300);
    recorder.screenOpened("event/tab", 0);
    await after(200);
    recorder.screenShown();
    await after(LATER);
    expect(sent().find(({ kind }) => kind === "fact")).toMatchObject({
      name: "notification-opened",
      outcome: "ok",
      ms: 500,
      screen: "event/tab",
      facts: { category: "events", was: "behind" },
      chapter: "c1",
    });
    expect(JSON.stringify(sent())).not.toContain("push-");
  });

  it("says that another screen opened than it promised, and which", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    const onEnd = vi.fn();
    recorder.notificationPressed(() => pushed({ onEnd }))?.went();
    recorder.screenOpened("home", 0);
    await after(150);
    recorder.screenShown();
    // Going on from there by hand doesn't make it right.
    await after(400);
    recorder.screenOpened("event", 100);
    recorder.screenShown();
    await after(LATER);
    expect(
      sent().filter(({ name }) => name === "notification-opened"),
    ).toMatchObject([
      { outcome: "failed", code: "wrong-screen", screen: "home", ms: 150 },
    ]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("wrong-screen", 150);
  });

  const chat = ["chat", undefined, "ok", 0];
  const screens = (rows: readonly ClientRow[]) =>
    rows.filter(({ kind }) => kind === "screen").map(whole);
  /** The chat is in front, and has been for a minute. */
  const inTheChat = async () => {
    const here = device();
    here.connect("a");
    here.recorder.screenOpened("chat", 0);
    here.recorder.screenShown();
    await after(MINUTE);
    return here;
  };

  it.each([
    ["before it, as they read the chat", 4_000],
    ["as its chapter was being switched to", -1_500],
  ])(
    "times its screen from the press, whatever they last touched %s",
    async (_when, before) => {
      const { recorder, sent } = await inTheChat();
      const press = recorder.notificationPressed(() => pushed({ was: "open" }));
      await after(2_000);
      press?.went();
      // The app sees no press of a banner, only how long ago the last touch was.
      recorder.screenOpened("home", 2_000 + before);
      recorder.screenOpened("event", 2_000 + before);
      await after(300);
      recorder.screenShown();
      await after(LATER);
      expect(screens(sent())).toEqual([chat, ["event", "chat", "ok", 2_300]]);
      expect(sent().find(({ kind }) => kind === "fact")?.ms).toBe(2_300);
    },
  );

  it("doesn't time its screen by a chat that never came, which they had opened before", async () => {
    const { recorder, sent } = await inTheChat();
    recorder.screenOpened("channel", 100);
    await after(20_000);
    recorder.notificationPressed(() => pushed({ was: "open" }))?.went();
    recorder.screenOpened("event", 20_100);
    await after(300);
    recorder.screenShown();
    await after(LATER);
    expect(screens(sent())).toEqual([
      chat,
      ["channel", "chat", "waiting", 10_000],
      ["channel", "chat", "abandoned", 20_100],
      ["event", "channel", "ok", 300],
    ]);
  });

  it("times its screen from the press though they look elsewhere before it comes", async () => {
    const { recorder, sent } = await inTheChat();
    const press = recorder.notificationPressed(() => pushed({ was: "open" }));
    await after(1_000);
    recorder.screenOpened("tasks", 100);
    await after(5_000);
    press?.went();
    recorder.screenOpened("event", 5_100);
    await after(300);
    recorder.screenShown();
    await after(LATER);
    expect(screens(sent())).toEqual([
      chat,
      ["tasks", "chat", "abandoned", 5_100],
      ["event", "tasks", "ok", 6_300],
    ]);
  });

  it("times its screen though the phone hands over the press before the app is in front", async () => {
    const { recorder, sent } = await inTheChat();
    recorder.away();
    await after(MINUTE);
    recorder.notificationPressed(() => pushed())?.went();
    recorder.screenOpened("event", 0);
    await after(200);
    recorder.back();
    await after(12_000);
    recorder.screenShown();
    await after(LATER);
    expect(
      sent()
        .filter(({ name }) => name === "event")
        .map(({ outcome, ms, facts }) => [outcome, ms, facts]),
    ).toEqual([
      ["waiting", 10_000, { start: "back" }],
      ["ok", 12_000, { start: "back" }],
    ]);
  });

  it.each([
    ["for good", MINUTE],
    ["only as they pressed it", 100],
  ])(
    "says that the connection was gone %s, which may be why another screen opened",
    async (_howLong, ms) => {
      const { recorder, connect, sent } = device();
      connect("a");
      recorder.online(false);
      const press = recorder.notificationPressed(() => pushed());
      setTimeout(() => recorder.online(true), ms);
      await after(200);
      press?.went();
      recorder.screenOpened("notifications", 0);
      recorder.screenShown();
      await after(2_000);
      // The next one is told by its own connection.
      await after(MINUTE);
      recorder.notificationPressed(() => pushed({ was: "open" }))?.stayed();
      await after(LATER);
      expect(
        sent()
          .filter(({ kind }) => kind === "fact")
          .map(({ code, facts }) => [code, facts]),
      ).toEqual([
        ["wrong-screen", { category: "events", was: "behind", offline: true }],
        ["wrong-screen", { category: "events", was: "open" }],
      ]);
    },
  );

  it("costs nobody anything when what the app says of it throws", () => {
    const { recorder, connect, onBroken } = device();
    connect("a");
    const broken = new TypeError("no destination");
    expect(
      recorder.notificationPressed(() => {
        throw broken;
      }),
    ).toBeUndefined();
    expect(onBroken).toHaveBeenCalledExactlyOnceWith(broken);
  });

  it("belongs to the account that pressed it", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.notificationPressed(() => pushed())?.went();
    connect("b");
    recorder.screenOpened("home", 0);
    recorder.screenShown();
    await after(LATER);
    expect(sent().filter(({ kind }) => kind === "fact")).toEqual([]);
  });

  it.each([
    ["its category", { category: "rush", promises: ["prospect"] }],
    ["the screen it promises", { category: "events", promises: ["bid-vote"] }],
    ["what the app knows of it", { category: "admin", quiet: true }],
  ])("names nobody when %s is a quiet feature's", async (_by, more) => {
    const here = device();
    here.connect("a");
    here.recorder.notificationPressed(() => pushed(more))?.stayed();
    const [row, ...rest] = await recorded(here);
    expect(rest).toEqual([]);
    expect(row).toEqual({
      id: expect.any(String) as string,
      at: expect.any(String) as string,
      kind: "fact",
      name: "notification-opened",
      outcome: "failed",
      code: "wrong-screen",
      chapter: "c1",
      quiet: true,
    });
  });
});

describe("what a screen finds wrong with itself", () => {
  it("leaves a row that says what, and none when nothing is", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.check("real-names", () => null);
    recorder.check("mine-on-screen", () => "below");
    await after(LATER);
    expect(sent()).toMatchObject([
      {
        kind: "check",
        name: "mine-on-screen",
        outcome: "failed",
        code: "below",
      },
    ]);
  });

  it("can be looked for each time the app is in front again", () => {
    const { recorder } = device();
    const look = vi.fn();
    const stop = recorder.onBack(look);
    recorder.back();
    expect(look).not.toHaveBeenCalled();
    recorder.away();
    recorder.back();
    expect(look).toHaveBeenCalledTimes(1);
    stop();
    recorder.away();
    recorder.back();
    expect(look).toHaveBeenCalledTimes(1);
  });

  it("isn't looked for while the app is behind another", async () => {
    const { recorder, connect, sent } = device();
    connect("a");
    recorder.away();
    const look = vi.fn(() => "below");
    recorder.check("mine-on-screen", look);
    await after(LATER);
    expect(look).not.toHaveBeenCalled();
    expect(sent()).toEqual([]);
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

  it("doesn't say that something failed which only had no connection, or was left", async () => {
    const VOTE = "PUT /v1/rush/bid-votes/names/{nameId}/ballot";
    const { recorder, connect, sent } = device();
    connect("a");
    const lost = { outcome: "failed", code: "TypeError", error: {} } as const;
    recorder.call(call(VOTE))(lost);
    await after(2_000);
    recorder.call(call(VOTE))(lost);
    recorder.online(false);
    recorder.call(call(VOTE))({ ...lost, outcome: "timed_out" });
    recorder.notificationPressed(() => pushed({ quiet: true }))?.stayed();
    recorder.online(true);
    await after(1);
    const answered = recorder.call(call(VOTE));
    const left = recorder.call(call(VOTE));
    recorder.away();
    recorder.back();
    // An answer is one, wherever the app was.
    answered({ outcome: "failed", code: "500" });
    left(lost);
    recorder.screenOpened("rush", 0);
    const file = recorder.upload();
    recorder.online(false);
    const error = new TypeError("Failed to fetch");
    file({ outcome: "failed", error });
    recorder.uiEvent("upload-failed", { kind: "network" }, error);
    await after(QUIET_LATER);
    expect(
      sent().map(({ name, outcome, code, facts }) => [
        name === VOTE ? "vote" : name,
        outcome,
        code,
        facts,
      ]),
    ).toEqual([
      ["vote", "failed", "TypeError", undefined],
      ["vote", "abandoned", undefined, undefined],
      ["vote", "abandoned", undefined, undefined],
      ["notification-opened", "abandoned", undefined, undefined],
      // Each said it was going as the app was left.
      ["vote", "waiting", undefined, undefined],
      ["vote", "waiting", undefined, undefined],
      ["vote", "failed", "500", undefined],
      ["vote", "abandoned", undefined, undefined],
      ["upload-failed", "abandoned", undefined, undefined],
      ["rush", "waiting", undefined, undefined],
    ]);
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

  describe("that a notification is about", () => {
    const READ_MARK = "PATCH /v1/notifications/{id}/read";
    const quietPush = (more: Partial<PressedNotification> = {}) =>
      pushed({
        category: "chat",
        promises: ["settings-page"],
        quiet: true,
        ...more,
      });
    const opens = async (recorder: Recorder, name: string, waitedMs = 0) => {
      recorder.screenOpened(name, waitedMs);
      await after(300);
      recorder.screenShown();
      await after(1_000);
    };
    /** What a row says of whoever left it, all but when and how long. */
    const said = (rows: readonly ClientRow[]) =>
      rows
        .filter((row) => !row.quiet)
        .map((row) => ({
          ...row,
          id: "",
          at: "",
          ms: 0,
          request_id: "",
          visit: "",
        }));

    /** One visit, with or without the press of a quiet push in the middle. */
    const visit = async (
      was: "closed" | "behind",
      pressed: boolean,
      then: "home" | "tasks",
    ) => {
      const here = device();
      const { recorder, connect } = here;
      connect("a");
      const press = () => {
        const push = recorder.notificationPressed(() => quietPush({ was }));
        // Read as it is pressed, and once more when that fails.
        recorder.call(call(READ_MARK, { path: { id: "n" } }))({
          outcome: "failed",
        });
        push?.went();
        // What the app asks for on the way there.
        expect(recorder.visit()).toBe("quiet");
        recorder.call(call(SAVE))({ outcome: "ok" });
      };
      const onQuiet = async () => {
        await opens(recorder, "settings-page");
        expect(recorder.visit()).toBe("quiet");
        recorder.uiEvent("toast-shown", { toast: "Saved" });
        recorder.call(call(SAVE))({ outcome: "ok" });
        await opens(recorder, "settings-page/section");
        recorder.call(call(READ_MARK, { path: { id: "n" } }))({
          outcome: "ok",
        });
      };
      if (was === "closed" && pressed) {
        recorder.screenOpened("home", 0);
        press();
        await onQuiet();
        if (then === "home") await opens(recorder, "home", 50);
      } else {
        await opens(recorder, "home");
        if (pressed) {
          press();
          await onQuiet();
          if (then === "home") await opens(recorder, "home", 50);
        }
      }
      await opens(recorder, "tasks", 50);
      recorder.call(call(SAVE))({ outcome: "ok" });
      expect(recorder.visit()).toMatch(/^v/);
      return recorded(here);
    };

    it.each(["closed", "behind"] as const)(
      "leaves the visit as it is without the press, when the app was %s",
      async (was) => {
        const without = said(await visit(was, false, "home"));
        expect(without.map(({ name, screen }) => [name, screen])).toEqual([
          ["home", undefined],
          ["tasks", "home"],
          [SAVE, "tasks"],
        ]);
        const rows = await visit(was, true, "home");
        expect(said(rows)).toEqual(without);
        expect(rows.filter((row) => row.quiet).map(({ name }) => name)).toEqual(
          [
            READ_MARK,
            SAVE,
            "settings-page",
            "notification-opened",
            "toast-shown",
            SAVE,
            "settings-page/section",
            READ_MARK,
          ],
        );
        // They went on from there, and the app's start is still told once.
        const onwards = said(await visit(was, true, "tasks"));
        expect(
          onwards.map(({ name, screen, facts }) => [
            name,
            screen,
            facts?.start,
          ]),
        ).toEqual(
          was === "closed"
            ? [
                // The app passed its own home on the way to what it opened.
                ["tasks", undefined, "cold"],
                [SAVE, "tasks", undefined],
              ]
            : [
                ["home", undefined, "cold"],
                ["tasks", "home", undefined],
                [SAVE, "tasks", undefined],
              ],
        );
      },
    );

    it("is never told by the next one, pressed while what it opened is in front", async () => {
      const here = device();
      const { recorder, connect } = here;
      connect("a");
      await opens(recorder, "home");
      recorder.notificationPressed(() => quietPush())?.went();
      await opens(recorder, "settings-page");
      // One that is no quiet feature's, left before it opened anything.
      recorder.notificationPressed(() => pushed())?.went();
      const rows = (await recorded(here)).filter(({ kind }) => kind === "fact");
      expect(rows.map(({ outcome }) => outcome)).toEqual(["ok", "abandoned"]);
      for (const row of rows) {
        expect(row.quiet).toBe(true);
        for (const telling of ["visit", "screen", "facts"]) {
          expect(row).not.toHaveProperty(telling);
        }
      }
    });

    it("is never told by a mark that one was read, whichever it was", async () => {
      const here = device();
      here.connect("a");
      for (const name of [READ_MARK, "POST /v1/notifications/read"]) {
        here.recorder.call(call(name))({ outcome: "ok" });
      }
      const rows = await recorded(here);
      expect(rows.map(({ quiet, visit }) => [quiet, visit])).toEqual([
        [true, undefined],
        [true, undefined],
      ]);
    });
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

  it("is still theirs while the session is read again", async () => {
    const { recorder, connect, sent } = device();
    const theirs = recorder.visit();
    connect("a");
    recorder.fact("signed-in", {});
    connect(undefined, { chapter: "" });
    recorder.fact("agreed", {});
    connect("a");
    recorder.fact("in-the-app", {});
    await after(LATER);
    expect(sent().map((row) => [row.name, row.visit, row.seq])).toEqual([
      ["signed-in", theirs, 1],
      ["agreed", theirs, 2],
      ["in-the-app", theirs, 3],
    ]);
  });

  it("keeps what came before the session was read for whoever it is", async () => {
    const { recorder, connect, sent } = device();
    recorder.fact("early", {});
    connect(undefined, { chapter: "" });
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
    connect(undefined);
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
    notificationPressed: (r) => {
      r.notificationPressed(() => pushed())?.stayed();
      const opened = r.notificationPressed(() => pushed());
      opened?.went();
      opened?.ended("left");
    },
    goingOn: (r) => {
      r.screenOpened("chat", 0);
      r.goingOn();
    },
    check: (r) =>
      r.check("real-names", () => {
        throw new Error("broken");
      }),
    away: (r) => {
      r.screenOpened("chat", 0);
      r.away();
    },
    onBack: (r) => {
      r.onBack(() => {
        throw new Error("broken");
      });
      r.away();
      r.back();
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
      // These read or set a word, and hold nothing that could throw.
      [
        ...Object.keys(ways),
        "back",
        "covered",
        "online",
        "visit",
        "wasAway",
      ].sort(),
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
      expect(onBroken).toHaveBeenCalledWith(
        expect.objectContaining({ message: "broken" }),
      );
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
