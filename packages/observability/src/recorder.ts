import {
  createNotificationWatch,
  type NotificationEnd,
  type NotificationPress,
  type PressedNotification,
} from "./notification-open";
import {
  isQuietName,
  isQuietRequest,
  isQuietRow,
  NOTIFICATION_OPENED,
  offersQuietChoice,
  QUIET_VISIT,
} from "./quiet-features";
import {
  asWord,
  type CheckName,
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

/** What opened the app, or a screen of it from outside: its clock starts there. */
interface Start {
  since: number;
  /** The app wasn't running, or was behind another. Neither: it was in front. */
  how?: "cold" | "back";
  /** A screen has said it, and no other does. */
  told?: boolean;
  /**
   * When the screen that ended without saying it did. Nobody waits until they
   * press something there.
   */
  heldAt?: number;
}
/** A screen whose content isn't there yet. */
interface Opening {
  start?: Start;
  /** When it came up, and the screen it was opened from. */
  at: number;
  from?: string;
  /**
   * The app went on from it by itself (Chat's home, on its way to the last
   * channel; a welcome with nothing left to ask). Nobody went there or left
   * it: its start is the next one's, and so is where it was opened from.
   */
  passedOn: boolean;
  end: (ending: Ending) => void;
}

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
  /** Null once a session has ended, undefined while the app hasn't read it. */
  account: string | null | undefined;
  chapter: string | null;
  /** Only once the chapter's own answer said so. */
  optedOut: boolean;
  post: PostRows;
}
/** What a wait may be put down to that isn't ours. */
type Meanwhile = { away?: true; offline?: true };
type PickedProperties = Readonly<Record<string, string | number | boolean>>;
export interface Ending {
  outcome: Outcome;
  code?: string;
}

type Draft = Pick<ClientRow, "kind" | "name"> &
  Partial<Omit<ClientRow, "facts" | "quiet">> & {
    facts?: Readonly<Record<string, unknown>>;
    /** Unsaid, it goes by where the member is as the row is written. */
    quiet?: boolean;
    /** What the screen it is about started with. */
    start?: Start;
  };

/** Something begun and not ended, as what happens meanwhile reaches it. */
interface Going {
  /** The app left the front. */
  left: () => void;
  /** The connection went. */
  cut?: () => void;
  /** Something of the phone's came down over the app. */
  covered?: () => void;
  /** And went again: it had come down at `since`. */
  uncovered?: (since: number) => void;
}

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

/** How a pressed notification ended, in the same words. */
const PRESSED: Readonly<Record<NotificationEnd, Ending>> = {
  shown: { outcome: "ok" },
  // Its chat said why it can't show the message.
  unreachable: { outcome: "refused" },
  left: { outcome: "abandoned" },
  "wrong-screen": { outcome: "failed", code: "wrong-screen" },
};
/** Whether a notification is a quiet feature's, which its category may not say. */
const isQuietPress = ({
  quiet,
  category,
  promises,
}: PressedNotification): boolean =>
  quiet || isQuietName(category) || (promises?.some(isQuietName) ?? false);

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
  startedAt = performance.now(),
  onBroken,
}: {
  store: RowStore;
  /** A random UUID (`randomClientId` in `@repo/api-sdk`). */
  newId: () => string;
  /** The app's version, or the web's build. */
  version?: string;
  /** The over-the-air update the phone runs. */
  updateId?: string | null;
  /**
   * When the app started, by `performance.now()`: the page, or on the phone the
   * app's own code, because it can't read when Android or iOS began to open it.
   */
  startedAt?: number;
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
  /** A quiet notification opened the screen, or it is where that went on to by itself. */
  let quietlyOpened = false;
  /** The screen is a quiet feature's, by that or by its name. */
  let quietHere = false;
  /** The last screen a row may name: where the next one is opened from. */
  let namedScreen: string | undefined;
  let opening: Opening | null = null;
  /** The app's own start: the first screen to leave a named row says it. */
  const launch: Start = { since: startedAt, how: "cold" };
  /** A notification just pressed: the clock of the screen it opens. */
  let starting: Start | undefined;
  let front = true;
  let offline = false;
  /** Of the upload that just failed, for the `upload-failed` that tells it. */
  let failedUpload: Meanwhile | undefined;
  /** When something of the phone's came down over the app, while it is there. */
  let coveredAt: number | null = null;
  const comingBack = new Set<() => void>();
  const notification = createNotificationWatch(
    safely((pressed: PressedNotification, how: NotificationEnd, ms: number) => {
      const { category, was, onEnd } = pressed;
      starting = undefined;
      add({
        kind: "fact",
        name: NOTIFICATION_OPENED,
        ...PRESSED[how],
        ms,
        facts: { category, was },
        quiet: quietHere || isQuietPress(pressed),
      });
      onEnd?.(how, ms);
    }),
  );
  const begun = new Set<Going>();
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
  /**
   * Whether what is done now is a quiet feature's. From the press of a quiet
   * notification on: what the app asks for on the way there would tell it.
   */
  const quietNow = (): boolean => {
    const pressed = notification.followed();
    return quietHere || (pressed !== undefined && isQuietPress(pressed));
  };
  /**
   * The different things this visit wrote to, by the ids in their paths. A
   * message is one of its own, by the id its sender gave it: the next one to
   * the same chat that goes doesn't bring back one that was lost.
   */
  const targets = new Map<string, number>();
  const targetOf = ({ path, body }: StartedCall): number | undefined => {
    const own = (body as { client_message_id?: unknown } | null | undefined)
      ?.client_message_id;
    const thing =
      typeof own === "string" ? own : Object.values(path ?? {}).join("|");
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
    // The app started in the first one.
    launch.told ||= visit !== "";
    starting = undefined;
    visit = `v${newId().replace(/-/g, "").slice(0, 16)}`;
    seq = 0;
    screen = undefined;
    quietlyOpened = false;
    quietHere = false;
    namedScreen = undefined;
    opening = null;
    notification.forget();
    for (const each of [begun, quietCalls, quietSheets, targets]) each.clear();
    failedUpload = undefined;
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
      (row.quiet ?? quietNow()) ||
      isQuietRow(row) ||
      quietCalls.has(row.request_id ?? "") ||
      (kind === "shown" && quietSheets.size > 0);
    const { start } = row;
    const facts = cleanFacts({
      ...row.facts,
      ...(start && { start: start.how }),
    });
    if (start && !quiet) start.told = true;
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
   * was left: `worthSaying` is asked for both. A screen's clock stands still
   * while the app is covered: nobody could see whether it had come.
   */
  const watch = (
    draft: Draft,
    limit: number,
    waitedMs: number,
    worthSaying: (outcome: Outcome, ms: number) => boolean,
    /** Filled with what happened to the app while it went on. */
    meanwhile: Meanwhile = {},
  ): ((ending: Ending) => void) => {
    const begunAt = performance.now();
    let since = begunAt - waitedMs;
    const about = { screen, quiet: quietNow(), ...draft };
    const [from, begunIn] = [visit, chapter];
    if (!front) meanwhile.away = true;
    if (offline) meanwhile.offline = true;
    let said = false;
    let ended = false;
    const pauses = draft.kind === "screen";
    const soFar = () =>
      (pauses && coveredAt !== null
        ? Math.max(coveredAt, begunAt)
        : performance.now()) - since;
    // Once another account has signed in, it is not theirs to tell.
    const say = (ending: Ending, ms: number) =>
      from === visit
        ? add({
            // The first screen comes up before the chapter is known.
            chapter: begunIn ?? chapter,
            ...about,
            ...ending,
            ms,
            facts: { ...about.facts, ...meanwhile },
          })
        : undefined;
    const waiting = () => {
      if (!said) say({ outcome: "waiting" }, soFar());
      said = true;
    };
    let late: unknown;
    const sayLate = () => {
      if (pauses && coveredAt !== null) return;
      late = setTimeout(safely(waiting), Math.max(0, limit - soFar()));
    };
    const going: Going = {
      left: () => {
        meanwhile.away = true;
        if (worthSaying("waiting", performance.now() - begunAt)) waiting();
      },
      cut: () => {
        meanwhile.offline = true;
      },
      covered: () => {
        if (pauses) clearTimeout(late);
      },
      uncovered: (at) => {
        if (!pauses) return;
        since += performance.now() - Math.max(at, begunAt);
        sayLate();
      },
    };
    sayLate();
    begun.add(going);
    return safely((ending) => {
      if (ended) return;
      ended = true;
      clearTimeout(late);
      begun.delete(going);
      const ms = soFar();
      const row =
        said || worthSaying(ending.outcome, ms) ? say(ending, ms) : undefined;
      // Lost, the row before it would say that this never finished.
      if (said) saveSoon();
      if (ending.outcome !== "failed") return;
      // A browser fails what a closing page has open just before the page hears
      // that it is going. Then nothing failed: it was left.
      const closing: Going = {
        left: () => {
          if (row) takeBack(row);
          going.left();
        },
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
    // One that isn't read yet is still whoever was here.
    const next = to.account === undefined ? (leaving ?? account) : to.account;
    // The app is still taking down the session a sign-out ended.
    if (leaving !== null && next === leaving) return;
    leaving = null;
    post = to.post;
    chapter = to.chapter ?? undefined;
    optedOut = to.optedOut;
    forgetOptedOut();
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

  /** The screen being opened: its content came, or it was left. */
  const endOpening = (outcome: Outcome): void => {
    const was = opening;
    opening = null;
    was?.end({ outcome });
    if (was?.start) was.start.heldAt = performance.now();
  };
  const openScreen = (name: string, waitedMs: number): void => {
    // Told first: a notification's row says the screen they leave.
    const opener = notification.screenOpened(name, waitedMs);
    const now = performance.now();
    const byItself = waitedMs === 0;
    const from = opening;
    if (from && !from.start?.told && !starting) {
      // Whatever was pressed was pressed before that one came up.
      from.passedOn = byItself || now - waitedMs <= from.at;
      if (from.passedOn) namedScreen = from.from;
    }
    endOpening("abandoned");
    // A press on the launch picture opens nothing: the first is the app's own.
    const start = [launch, ...(byItself ? [starting, from?.start] : [])].find(
      (each) => each && !each.told,
    );
    starting = undefined;
    const back = quietHere && name === namedScreen;
    quietlyOpened = opener
      ? isQuietPress(opener)
      : quietlyOpened && byItself && !back;
    quietHere = quietlyOpened || isQuietName(name);
    // Back from a quiet screen to the one before it. A row would say it was
    // opened from itself, which is how anyone could tell where they had been.
    if (back && !quietHere && launch.told) return;
    if (start?.heldAt !== undefined) {
      start.since += Math.max(0, now - waitedMs - start.heldAt);
      start.heldAt = undefined;
    }
    const next: Opening = {
      start,
      at: now,
      from: namedScreen,
      passedOn: false,
      end: () => undefined,
    };
    next.end = watch(
      {
        kind: "screen",
        name,
        screen: back ? undefined : namedScreen,
        quiet: quietHere,
        request_id: `req_${newId()}`,
        start,
      },
      STILL_WAITING_MS,
      start ? now - start.since : waitedMs,
      (outcome) => outcome !== "abandoned" || !next.passedOn,
    );
    opening = next;
  };

  return {
    /**
     * For the header that puts the visit on the API's own row of a call too, or
     * what makes that row quiet, when a quiet screen asks. Read for each call.
     */
    visit: () => (quietNow() ? QUIET_VISIT : visit),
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
      const about = event === "upload-failed" ? failedUpload : undefined;
      if (about) failedUpload = undefined;
      add(shown(event, { ...rest, ...(tells && { how }), ...about }));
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
      const quiet = isQuietRequest(route, call.body) || quietNow();
      if (quiet) noteQuietCall(call.requestId);
      return watch(
        {
          kind: "act",
          name,
          request_id: call.requestId,
          chapter: call.chapterId ?? undefined,
          target: read || quiet ? undefined : targetOf(call),
          quiet,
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
    upload: beginning(() => {
      const meanwhile: Meanwhile = {};
      const ended = watch(
        { kind: "shown", name: "upload", request_id: `req_${newId()}` },
        STILL_WAITING_MS,
        0,
        (outcome) => outcome !== "failed",
        meanwhile,
      );
      return (ending) => {
        if (ending.outcome === "failed") failedUpload = meanwhile;
        ended(ending);
      };
    }),

    /** A screen came up, `waitedMs` after the press that opened it, or 0 for none. */
    screenOpened: safely((name: string, waitedMs: number) => {
      openScreen(name, waitedMs);
      // One whose closing nobody heard went with its screen.
      quietSheets.clear();
      screen = name;
      if (!quietHere) namedScreen = name;
    }),
    /** Its content is there. */
    screenShown: safely(() => {
      endOpening("ok");
      if (screen !== undefined) notification.screenShown(screen);
    }),

    /** The app is going on by itself, to a page that loads anew. */
    goingOn: safely(() => {
      if (opening) opening.passedOn = true;
      endOpening("abandoned");
    }),

    /** A notification was pressed: a push, a row of the list, a browser's own. */
    notificationPressed: (
      /** Worked out in here, where what it throws costs only the row. */
      tell: () => PressedNotification,
    ): NotificationPress | undefined => {
      try {
        const pressed = tell();
        const again = notification.followed()?.id === pressed.id;
        const { went, stayed, ended } = notification.pressed(
          pressed,
          () => screen,
        );
        // One that started the app is timed from that.
        if (!again && pressed.was !== "closed") {
          starting = {
            since: performance.now(),
            how: pressed.was === "behind" ? "back" : undefined,
          };
        }
        return {
          went: safely(went),
          stayed: safely(stayed),
          ended: safely(ended),
        };
      } catch (error) {
        broke(error);
        return undefined;
      }
    },

    /**
     * What a screen found wrong with itself: `look` answers with a word for
     * it, or null. Never while the app is behind another.
     */
    check: safely((name: CheckName, look: () => string | null) => {
      const code = front ? look() : null;
      if (code) add({ kind: "check", name, outcome: "failed", code });
    }),

    /** The app left the front, perhaps for good. */
    away: safely(() => {
      front = false;
      for (const each of begun) each.left();
      coveredAt = null;
      notification.left();
      save();
      named.sendIfRested();
    }),
    /**
     * Something of the phone's is over the app, which goes on under it: iOS's
     * Control Center, a permission prompt. `away` or `back` says it is gone.
     */
    covered: () => {
      if (!front || coveredAt !== null) return;
      coveredAt = performance.now();
      for (const each of begun) each.covered?.();
    },
    /** And is in view again. */
    back: () => {
      const wasAway = !front;
      front = true;
      if (coveredAt !== null) {
        const at = coveredAt;
        coveredAt = null;
        for (const each of begun) each.uncovered?.(at);
      }
      if (!wasAway) return;
      // It started behind another, and nobody waited for it until now.
      if (screen === undefined) launch.since = performance.now();
      for (const look of comingBack) look();
    },
    /** Calls `look` each time the app is in front again, until told to stop. */
    onBack: (look: () => void): (() => void) => {
      const kept = safely(look);
      comingBack.add(kept);
      return () => void comingBack.delete(kept);
    },
    /** Whether the device has a connection: what waits without one says so. */
    online: (is: boolean) => {
      offline = !is;
      if (offline) for (const each of begun) each.cut?.();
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
