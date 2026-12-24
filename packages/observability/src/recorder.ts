import {
  isQuietName,
  isQuietRequest,
  isQuietRow,
  offersQuietChoice,
  QUIET_VISIT,
} from "./quiet-features";
import {
  asWord,
  cleanFacts,
  type ClientRow,
  type Outcome,
  ROWS_PER_POST,
  SLOW_READ_MS,
  UNRECORDED_ROUTES,
} from "./row";
import type { UiEventName } from "./ui-events";

// This package's types name no runtime; every one it runs on has these.
declare const setTimeout: (run: () => void, ms: number) => unknown;
declare const clearTimeout: (timer: unknown) => void;
declare const performance: { now(): number };

/** Where rows wait on the device: `AsyncStorage` as it is, or `localStorage`. */
export interface RowStore {
  getAllKeys(): Promise<readonly string[]> | readonly string[];
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
}

/** What one post carries. `account` lets the API refuse rows that are not the caller's. */
export type RowsPost = { account: string; sent_at: string; rows: ClientRow[] };
/** Sends rows as the signed-in member: the answer's status, null when none came. */
export type PostRows = (post: RowsPost) => Promise<number | null>;

/** One call the app makes to the API, as it starts (`onCall` in `@repo/api-sdk`). */
export interface StartedCall {
  method: string;
  /** Whether it only reads. */
  read: boolean;
  /** Its path as the contract writes it: `/v1/tasks/{id}`. */
  route: string;
  requestId: string;
  chapterId: string | null;
  /** How long it has waited already, for a sign-in or a held screen. */
  waitedMs: number;
  /** The ids its path was given and its body. They are looked at and never kept. */
  path?: Readonly<Record<string, unknown>>;
  body?: unknown;
}
/** Who is signed in, where, and how to send as them. */
export interface Connection {
  account: string | null;
  chapter: string | null;
  /** Only once the chapter's own answer said so. */
  optedOut: boolean;
  post: PostRows;
}
type PickedProperties = Readonly<Record<string, string | number | boolean>>;
export interface Ending {
  outcome: Outcome;
  code?: string;
}

type Draft = Pick<ClientRow, "kind" | "name"> &
  Partial<Omit<ClientRow, "facts">> & {
    facts?: Readonly<Record<string, unknown>>;
  };

const ROWS_KEPT = 500;
const KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000;
/** Nobody reads a row within the hour, and each post costs the API as much as a save. */
const POST_GAP_MS = 60_000;
const LONGEST_GAP_MS = 5 * 60_000;
/** On top of the gap, a random part of this passes before a quiet row goes. */
const QUIET_WAIT_MS = 10 * 60_000;
/** How soon a failure is on disk. Thirty reads failing at once are one write. */
const SAVE_WITHIN_MS = 200;
/** And how soon after that the next: each writes every row, and an outage is all failures. */
const SAVE_GAP_MS = 30_000;
/** How long a sign-out waits for the last rows to go: nothing on screen says that it does. */
const LAST_SEND_MS = 500;
const STILL_WAITING_MS = 10_000;
/** A message is watched as it goes. */
const SEND_WAITING_MS = 3_000;
const CHAT_SEND = "POST /v1/channels/{id}/messages";

const KEYS = "frapp-rows:";
const keysOf = (account: string) => `${KEYS}${account}:`;
/** Left by a sign-out until the next sign-in, for the browser's other tabs. */
const SIGNED_OUT = "frapp-rows-signed-out";

/**
 * What a device has room for. While the API is away an open app asks again and
 * again by itself, so those go first: what the member did is told nowhere else.
 */
function trimmed(rows: ClientRow[]): ClientRow[] {
  let over = rows.length - ROWS_KEPT;
  if (over <= 0) return rows;
  return rows
    .filter(({ name }) => !(name.startsWith("GET ") && over-- > 0))
    .slice(-ROWS_KEPT);
}

/** Whether the API is done with a batch. Any other answer, or none, keeps it. */
const settled = (status: number | null) =>
  status !== null &&
  ((status >= 200 && status < 300) || [400, 403, 413].includes(status));

const fresh = (row: ClientRow) => Date.now() - Date.parse(row.at) < KEPT_FOR_MS;

function rowsIn(text: string | null): ClientRow[] {
  try {
    return (JSON.parse(text ?? "[]") as ClientRow[]).filter(fresh);
  } catch {
    return [];
  }
}

/** How a photo pick ended, in the words a row uses. */
const PICKED: Readonly<Record<string, Outcome>> = {
  picked: "ok",
  cancelled: "abandoned",
  refused: "refused",
  blocked: "refused",
};

/** An interface event (`ui-events.ts`) as a row. */
function shown(event: UiEventName, picked: PickedProperties): Draft {
  const { ok, ms, code, outcome, ...facts } = picked;
  return {
    kind: "shown",
    name: event,
    outcome:
      event === "upload-failed" || ok === false
        ? "failed"
        : ok === true
          ? "ok"
          : PICKED[String(outcome)],
    code: typeof code === "string" ? code : undefined,
    ms: typeof ms === "number" ? ms : undefined,
    facts: Object.fromEntries(
      Object.entries(facts).map(([name, value]) => [
        name,
        typeof value === "string" ? asWord(value) : value,
      ]),
    ),
  };
}

const after = (ms: number) =>
  new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/**
 * Keeps what the app recorded and sends it to `POST /v1/rows`
 * (`spec/behavior/observability.md` § Records). Rows wait under the account
 * that made them and go only with that account's sign-in.
 *
 * Nothing here can fail or slow what a member does: each way in keeps its own
 * errors to itself, and nobody waits for one but a sign-out, for half a second.
 */
export function createRecorder({
  store,
  newId,
  version,
  updateId,
  onBroken,
}: {
  store: RowStore;
  /** A random UUID (`randomClientId` in `@repo/api-sdk`). */
  newId: () => string;
  /** The app's version, or the web's build. */
  version?: string;
  /** The over-the-air update the phone runs. */
  updateId?: string | null;
  /** Told once, of the first step that threw: a recorder that broke is only silence. */
  onBroken: (error: unknown) => void;
}) {
  let told = false;
  const broke = (error: unknown): void => {
    if (told) return;
    told = true;
    try {
      onBroken(error);
    } catch {
      // Nowhere left to say it.
    }
  };
  /** Keeps whatever a step throws from whoever called it. */
  const safely =
    <A extends unknown[]>(step: (...args: A) => void) =>
    (...args: A): void => {
      try {
        step(...args);
      } catch (error) {
        broke(error);
      }
    };

  const update = updateId?.slice(0, 8).toLowerCase();
  let rows: ClientRow[] = [];
  /** Undefined until a session has been read, null once it has ended. */
  let account: string | null | undefined;
  /** Whose sign-out this was, until the app says the session is gone. */
  let leaving: string | null = null;
  let chapter: string | undefined;
  let optedOut = false;

  // On disk: a key for each time an account signs in here, so two tabs never
  // write over each other.
  let key = "";
  let onDisk = false;
  let saving: unknown;
  let savedAt = -Infinity;
  let stored: Promise<void> = Promise.resolve();
  /** One storage step after another. Full or refused storage costs the rows only. */
  const inStore = (step: () => unknown): Promise<void> =>
    (stored = stored.then(step).then(
      () => undefined,
      () => undefined,
    ));
  let queued = false;
  const save = (): void => {
    clearTimeout(saving);
    saving = undefined;
    // One at a time, written out when its turn comes: storage that never
    // answers must not pile up copies.
    if (!account || queued) return;
    queued = true;
    void inStore(() => {
      queued = false;
      if (!account) return undefined;
      savedAt = performance.now();
      onDisk = rows.length > 0;
      return onDisk
        ? store.setItem(key, JSON.stringify(rows))
        : store.removeItem(key);
    });
  };
  /**
   * Leaves the account's rows for its next sign-in: its session ended some
   * other way than by hand, and they say how. By hand in another tab counts.
   */
  const putAway = (): void => {
    const [at, any, text] = [key, rows.length > 0, JSON.stringify(rows)];
    void inStore(async () => {
      const byHand = (await store.getItem(SIGNED_OUT)) !== null;
      if (any && !byHand) await store.setItem(at, text);
      else await store.removeItem(at);
    });
  };

  // To the API.
  let post: PostRows | undefined;
  /** One line of posts, one after another, for the rows that are `mine`. */
  const postsOf = (
    mine: (row: ClientRow) => boolean,
    wait: (gap: number) => number,
  ) => {
    let size = ROWS_PER_POST;
    let gap = POST_GAP_MS;
    let postedAt = -Infinity;
    let due: unknown;
    let sending: Promise<number | null> | null = null;
    /** How long until the next may go. */
    const rest = () => postedAt + gap - performance.now();
    const sendOnce = async (): Promise<number | null> => {
      const who = account;
      rows = rows.filter(fresh);
      const batch = rows.filter(mine).slice(0, size);
      if (!who || !post || batch.length === 0) return 204;
      postedAt = performance.now();
      let status: number | null = null;
      try {
        const sent_at = new Date().toISOString();
        status = await post({ account: who, sent_at, rows: batch });
      } catch {
        // No answer.
      }
      // Another account signed in meanwhile. These wait under the one that made them.
      if (account !== who) return status;
      if (status === 413 && batch.length > 1) {
        size = Math.ceil(batch.length / 2);
        return sendOnce();
      }
      if (settled(status)) {
        const gone = new Set(batch.map((row) => row.id));
        rows = rows.filter((row) => !gone.has(row.id));
        gap = POST_GAP_MS;
        size = Math.min(size * 2, ROWS_PER_POST);
      } else gap = Math.min(gap * 2, LONGEST_GAP_MS);
      if (onDisk || !settled(status)) save();
      return status;
    };
    const send = (): Promise<number | null> =>
      (sending ??= sendOnce()
        .catch((error: unknown) => {
          broke(error);
          return null;
        })
        .finally(() => {
          sending = null;
        }));
    const schedule = (ms = wait(gap)): void => {
      if (due || !account || !post || !rows.some(mine)) return;
      const at = Date.now() + ms;
      due = setTimeout(() => {
        due = undefined;
        // A sleeping phone's timers all go off as it wakes, and two posts in
        // that one moment would be one member's.
        if (Date.now() - at > POST_GAP_MS) schedule();
        // Leaving the app sends too, between two of these.
        else if (rest() > 0) schedule(rest());
        else void send().then(() => schedule());
      }, ms);
    };
    return {
      schedule,
      send,
      sendIfRested: (): void => {
        if (rest() <= 0) void send();
      },
      /** For another account: the API may be back. */
      restart: (): void => {
        gap = POST_GAP_MS;
      },
    };
  };
  const named = postsOf(
    (row) => !row.quiet,
    (gap) => gap,
  );
  /**
   * Quiet rows go by themselves and at a time that says nothing, because
   * Google's log stamps each line as it comes: beside the member's other rows
   * they would say who.
   */
  const unnamed = postsOf(
    (row) => row.quiet === true,
    (gap) => gap + Math.random() * QUIET_WAIT_MS,
  );
  const schedule = (): void => {
    named.schedule();
    unnamed.schedule();
  };

  /** Takes in what this account left here: an app that died, a closed tab. */
  const adopt = (who: string): void => {
    void inStore(async () => {
      const done: string[] = [];
      let left: ClientRow[] = [];
      for (const each of await store.getAllKeys()) {
        if (!each.startsWith(KEYS) || each === key) continue;
        const theirs = rowsIn(await store.getItem(each));
        const mine = each.startsWith(keysOf(who));
        if (mine) left = [...left, ...theirs];
        // Another account's wait for its own sign-in, seven days at most.
        if (mine || theirs.length === 0) done.push(each);
      }
      if (account !== who) return;
      if (left.length > 0) {
        rows = trimmed([...left, ...rows]);
        forgetOptedOut();
        save();
        schedule();
      }
      for (const each of done) void inStore(() => store.removeItem(each));
    });
  };
  const forgetOptedOut = (): void => {
    if (optedOut) rows = rows.filter((row) => row.chapter !== chapter);
  };

  // Where the member is, and what this visit has counted.
  let visit = "";
  let seq = 0;
  let screen: string | undefined;
  /** The last screen a row may name: where the next one is opened from. */
  let namedScreen: string | undefined;
  let opening: { name: string; from?: string; since: number } | null = null;
  let front = true;
  /** One for each thing begun and not ended: the app left while it was going. */
  const begun = new Set<() => void>();
  /**
   * The last quiet calls. An error card carries its call's request id, and must
   * not name who made one of these.
   */
  const quietCalls = new Set<string>();
  const noteQuietCall = (requestId: string): void => {
    quietCalls.add(requestId);
    const [oldest] = quietCalls;
    if (quietCalls.size > 100 && oldest) quietCalls.delete(oldest);
  };
  /**
   * The quiet sheets that are open, and what was opened over them: a picker for
   * the reason of a report has the name every picker has.
   */
  const quietSheets = new Set<string>();
  const onQuietScreen = () => screen !== undefined && isQuietName(screen);
  /** The different things this visit wrote to, by the ids in their paths. */
  const targets = new Map<string, number>();
  const targetOf = (path: StartedCall["path"]): number | undefined => {
    const thing = Object.values(path ?? {}).join("|");
    if (!thing) return undefined;
    const known = targets.get(thing) ?? targets.size + 1;
    targets.set(thing, known);
    return known;
  };
  /**
   * A visit is one account's. Nothing of it carries over to the next one on
   * this device: not a number, a screen, or a call that is still going.
   */
  const startVisit = (): void => {
    visit = `v${newId().replace(/-/g, "").slice(0, 16)}`;
    seq = 0;
    screen = undefined;
    namedScreen = undefined;
    opening = null;
    for (const each of [begun, quietCalls, quietSheets, targets]) each.clear();
  };
  startVisit();

  /** For what an app that dies next must not take with it. */
  const saveSoon = (): void => {
    const next = savedAt + SAVE_GAP_MS - performance.now();
    saving ??= setTimeout(safely(save), Math.max(SAVE_WITHIN_MS, next));
  };
  const add = (draft: Draft): ClientRow | undefined => {
    if (account === null || optedOut) return undefined;
    const row = { chapter, screen, ...draft };
    const { kind, name, outcome, code } = row;
    const said = {
      id: newId(),
      at: new Date().toISOString(),
      kind,
      name,
      outcome,
      code,
      chapter: row.chapter,
    };
    const quiet =
      row.quiet ||
      isQuietRow(row) ||
      quietCalls.has(row.request_id ?? "") ||
      (kind === "shown" && quietSheets.size > 0);
    const facts = cleanFacts(row.facts ?? {});
    // A quiet row says no more than what it is, and takes no number.
    const kept: ClientRow = quiet
      ? { ...said, quiet }
      : {
          ...said,
          ms: row.ms === undefined ? undefined : Math.round(row.ms),
          request_id: row.request_id,
          target: row.target,
          screen: row.screen,
          facts: Object.keys(facts).length > 0 ? facts : undefined,
          visit,
          seq: (seq += 1),
          version,
          update_id: update,
        };
    rows = trimmed([...rows, kept]);
    if (outcome && outcome !== "ok") saveSoon();
    schedule();
    return kept;
  };
  /** Unsays a row: its number too, or the gap would say that one was lost. */
  const takeBack = (row: ClientRow): void => {
    if (!rows.includes(row)) return;
    rows = rows.filter((each) => each !== row);
    if (row.seq === undefined) return;
    for (const each of rows) {
      if (each.visit === visit && each.seq && each.seq > row.seq) each.seq -= 1;
    }
    seq -= 1;
  };

  /**
   * Something that may never end on this device. Still going after `limit`, or
   * as the app leaves the front, it says so once; `waiting` with no row after
   * it never finished here. A quick read says neither how it ended nor that it
   * was left: `worthSaying` is asked for both.
   */
  const watch = (
    draft: Draft,
    limit: number,
    waitedMs: number,
    worthSaying: (outcome: Outcome, ms: number) => boolean,
  ): ((ending: Ending) => void) => {
    const begunAt = performance.now();
    const since = begunAt - waitedMs;
    const about = { chapter, screen, ...draft };
    const from = visit;
    let away = !front;
    let said = false;
    let ended = false;
    // Once another account has signed in, it is not theirs to tell.
    const say = (ending: Ending, ms: number) =>
      from === visit
        ? add({ ...about, ...ending, ms, facts: away ? { away } : undefined })
        : undefined;
    const waiting = () => {
      if (!said) say({ outcome: "waiting" }, performance.now() - since);
      said = true;
    };
    const left = () => {
      away = true;
      if (worthSaying("waiting", performance.now() - begunAt)) waiting();
    };
    const late = setTimeout(safely(waiting), Math.max(0, limit - waitedMs));
    begun.add(left);
    return safely((ending) => {
      if (ended) return;
      ended = true;
      clearTimeout(late);
      begun.delete(left);
      const ms = performance.now() - since;
      const row =
        said || worthSaying(ending.outcome, ms) ? say(ending, ms) : undefined;
      // Lost, the row before it would say that this never finished.
      if (said) saveSoon();
      if (ending.outcome !== "failed") return;
      // A browser fails what a closing page has open just before the page hears
      // that it is going. Then nothing failed: it was left.
      const closing = () => {
        if (row) takeBack(row);
        left();
      };
      begun.add(closing);
      setTimeout(() => begun.delete(closing), 0);
    });
  };
  /** A way in that answers with how to end what it began. */
  const beginning =
    <A extends unknown[]>(begin: (...args: A) => (ending: Ending) => void) =>
    (...args: A): ((ending: Ending) => void) => {
      try {
        return begin(...args);
      } catch (error) {
        broke(error);
        return () => undefined;
      }
    };

  /** Records nothing more for `who`, whom the app still calls signed in. */
  const stop = (who: string): void => {
    clearTimeout(saving);
    saving = undefined;
    rows = [];
    account = null;
    leaving = who;
    startVisit();
  };
  /** Forgets everything `who` recorded here, on the disk too. */
  const forget = (who: string): void => {
    void inStore(async () => {
      await store.setItem(SIGNED_OUT, "1");
      for (const each of await store.getAllKeys())
        if (each.startsWith(keysOf(who))) await store.removeItem(each);
    });
    stop(who);
  };

  /** What the app last said, for a member whose sign-out didn't happen. */
  let latest: Connection | null = null;
  const connect = (to: Connection): void => {
    latest = to;
    // The app is still taking down the session a sign-out ended.
    if (leaving !== null && to.account === leaving) return;
    leaving = null;
    post = to.post;
    chapter = to.chapter ?? undefined;
    optedOut = to.optedOut;
    forgetOptedOut();
    // Null before any session was read is "not known yet".
    const next = to.account ?? (account === undefined ? undefined : null);
    if (next !== account) {
      if (account) {
        putAway();
        rows = [];
        onDisk = false;
      }
      // Before anyone signed in there was only the one who does now.
      if (account !== undefined) startVisit();
      account = next;
      if (next) {
        key = `${keysOf(next)}${newId()}`;
        named.restart();
        unnamed.restart();
        void inStore(() => store.removeItem(SIGNED_OUT));
        // What it recorded before the session was read.
        if (rows.length > 0) save();
        adopt(next);
      }
    }
    schedule();
  };

  /** The screen being opened, written once: its content came, or it was left. */
  const endOpening = (outcome: Outcome): void => {
    if (!opening) return;
    const { name, from, since } = opening;
    opening = null;
    const ms = performance.now() - since;
    add({ kind: "screen", name, screen: from, outcome, ms });
  };

  return {
    /**
     * For the header that puts the visit on the API's own row of a call too, or
     * what makes that row quiet, when a quiet screen asks. Read for each call.
     */
    visit: () => (onQuietScreen() ? QUIET_VISIT : visit),
    /** For the header that says which update the phone runs. */
    update,

    /** Something that has just happened. */
    add: safely(add),
    /** An interface event. */
    uiEvent: safely((event: UiEventName, picked: PickedProperties) => {
      const sheet = String(picked.sheet);
      if (
        event === "sheet-opened" &&
        (quietSheets.size > 0 || isQuietName(sheet))
      ) {
        quietSheets.add(sheet);
      }
      const { how, ...rest } = picked;
      const tells = how !== undefined && !offersQuietChoice(sheet);
      add(shown(event, tells ? { ...rest, how } : rest));
      if (event === "sheet-closed") quietSheets.delete(sheet);
    }),
    /** `record()` in the apps. */
    fact: safely((name: string, facts: Readonly<Record<string, unknown>>) =>
      add({ kind: "fact", name, facts }),
    ),

    /** One call to the API; the answer says how it ended. */
    call: beginning((call: StartedCall) => {
      const { method, read, route } = call;
      if (UNRECORDED_ROUTES.has(route)) return () => undefined;
      const name = `${method} ${route}`;
      const quiet = isQuietRequest(route, call.body) || onQuietScreen();
      if (quiet) noteQuietCall(call.requestId);
      return watch(
        {
          kind: "act",
          name,
          request_id: call.requestId,
          chapter: call.chapterId ?? undefined,
          target: read || quiet ? undefined : targetOf(call.path),
          quiet: quiet || undefined,
        },
        name === CHAT_SEND ? SEND_WAITING_MS : STILL_WAITING_MS,
        call.waitedMs,
        (outcome, ms) =>
          !read ||
          ms > SLOW_READ_MS ||
          !["ok", "abandoned", "waiting"].includes(outcome),
      );
    }),

    /**
     * One photo or file going up, which passes our API by. One that failed is
     * told by `upload-failed`, so here only if a row said it was going.
     */
    upload: beginning(() =>
      watch(
        { kind: "shown", name: "upload", request_id: `req_${newId()}` },
        STILL_WAITING_MS,
        0,
        (outcome) => outcome !== "failed",
      ),
    ),

    /** A screen came up, `waitedMs` after the press that opened it. */
    screenOpened: safely((name: string, waitedMs: number) => {
      endOpening("abandoned");
      // One whose closing nobody heard went with its screen.
      quietSheets.clear();
      // Back from a quiet screen to the one before it. A row would say it was
      // opened from itself, which is how anyone could tell where they had been.
      const back = name === namedScreen && name !== screen;
      const since = performance.now() - waitedMs;
      opening = back ? null : { name, from: namedScreen, since };
      screen = name;
      if (!isQuietName(name)) namedScreen = name;
    }),
    /** Its content is there. */
    screenShown: safely(() => endOpening("ok")),

    /** The app left the front, perhaps for good. */
    away: safely(() => {
      front = false;
      for (const left of begun) left();
      endOpening("abandoned");
      save();
      named.sendIfRested();
    }),
    /** And is in view again. */
    back: () => {
      front = true;
    },

    connect: safely(connect),

    /**
     * The member is signing out: sends what is left, for half a second at most, then
     * forgets it. Quiet rows are only forgotten, because sent now they would
     * say who. When the API refuses the session itself (401) all of them stay
     * for the account's next sign-in: they say how it ended.
     */
    async signOut(): Promise<void> {
      const who = account;
      if (!who) return;
      try {
        const rest = async () => {
          let status = await named.send();
          while (rows.some((row) => !row.quiet) && settled(status)) {
            status = await named.send();
          }
          return status;
        };
        const status = await Promise.race([rest(), after(LAST_SEND_MS)]);
        if (account !== who) return;
        if (status === 401) {
          putAway();
          stop(who);
        } else forget(who);
        await Promise.race([stored, after(LAST_SEND_MS)]);
      } catch (error) {
        broke(error);
        if (account === who) safely(stop)(who);
      }
    },

    /** The sign-out failed, so the member is still here: they go on in a new visit. */
    stayed: safely(() => {
      leaving = null;
      if (latest) connect(latest);
    }),

    /** The member deleted their account: nothing it recorded stays or goes. */
    accountDeleted: safely(() => {
      if (account) forget(account);
    }),
  };
}

export type Recorder = ReturnType<typeof createRecorder>;

let live: Recorder | null = null;

/** The app's one recorder; null takes it off again (a test). */
export function setRecorder(recorder: Recorder | null): void {
  live = recorder;
}
export const getRecorder = (): Recorder | null => live;
