/**
 * The console's one cache (#7177): a read is kept until a fact it depends on
 * changes, and never longer than its ceiling.
 *
 * Facts change only through `announce` (changes.ts), which is the one place
 * every change passes. Each announce moves a version per fact it names: one
 * per list (an area), and one for the issue or pull request. A change to one
 * item that moves no list (a comment) leaves every list's reads kept. A kept read remembers the
 * versions it was read at, and is read again once any of them has moved. The
 * ceiling (60 seconds unless a read says less) is the backstop for a write
 * that forgot to announce, and for words that change with the clock alone
 * ("no call for 14 minutes").
 *
 * In this process only: the console is one process (package.json), so there
 * is no Redis and no other service to keep in step.
 */

import { createHash } from "node:crypto";

import { itemOf, type Area, type Change, type Fact } from "./changes.js";

/** The longest a read is kept when it does not say. */
export const KEPT_MS = 60_000;
/** How many reads are kept at once; the one used longest ago goes first. */
export const KEPT_MOST = 500;

export interface KeptBy {
  /** The lists (areas) whose change makes this read stale. Empty for a read only its ceiling and `drop` end. */
  areas: readonly Area[];
  /** The issue or pull request, or the several, whose own change makes it stale, as well as its areas'. */
  issue?: number | readonly number[];
  /** Its ceiling. Left out, the cache's own (`KEPT_MS`, or what the server was given). */
  maxMs?: number;
}

/** How a read that names its facts (web/routes.ts `Read.facts`) is kept: by its lists, and by each item it names. */
export function keptByFacts(facts: readonly Fact[], maxMs?: number): KeptBy {
  const areas: Area[] = [];
  const items: number[] = [];
  for (const fact of facts) {
    const number = itemOf(fact);
    if (number === null) areas.push(fact as Area);
    else items.push(number);
  }
  const issue = items.length === 1 ? items[0] : items.length ? items : undefined;
  return { areas, ...(issue === undefined ? {} : { issue }), ...(maxMs === undefined ? {} : { maxMs }) };
}

export interface FactCache {
  /** Moves the versions a change names. The server calls it from `onAnnounce`, before any page hears. */
  heard(change: Change): void;
  /** The answer kept under `key` while none of `by`'s versions has moved and its ceiling has not passed; else `read()`, kept. A read on its way is shared; a failed one is not kept. */
  kept<T>(key: string, by: KeptBy, read: () => Promise<T>): Promise<T>;
  /** As `kept`, with the tag of the answer given while it still stands, else null: never another read's tag. */
  keptTagged<T>(key: string, by: KeptBy, read: () => Promise<T>): Promise<{ value: T; tag: string | null }>;
  /** The last answer kept under `key` however old, and when it was read; undefined when none has landed. */
  peek<T>(key: string): { value: T; at: number } | undefined;
  /** Forgets `key`, so its next read asks again. */
  drop(key: string): void;
  /** The tag of the answer `kept` would give for `key` now without reading, or null when it would read. One answer, one tag, never shared across a restart: what an ETag is made from. */
  tagOf(key: string, by: KeptBy): string | null;
  /** How many answers are kept: for tests. */
  size(): number;
}

interface Entry {
  /** Which answer this is: no two in this process share one. */
  id: number;
  stamp: string;
  at: number;
  answer: Promise<unknown>;
  value?: { value: unknown; at: number };
}

export function createFactCache({ now = () => Date.now(), keptMs = KEPT_MS, most = KEPT_MOST }: { now?: () => number; keptMs?: number; most?: number } = {}): FactCache {
  const areaVersion = new Map<Area, number>();
  const issueVersion = new Map<number, number>();
  const entries = new Map<string, Entry>();
  let made = 0;
  // A restart forgets the versions, so a tag made before it must never match one made after.
  const boot = createHash("sha256").update(`${process.pid}:${now()}:${Math.random()}`).digest("base64url").slice(0, 8);

  const stampOf = (by: KeptBy) =>
    `${by.areas.map((area) => `${area}.${areaVersion.get(area) ?? 0}`).join(",")}${(by.issue === undefined ? [] : typeof by.issue === "number" ? [by.issue] : by.issue).map((issue) => `#${issue}.${issueVersion.get(issue) ?? 0}`).join("")}`;
  const ceilingOf = (by: KeptBy) => by.maxMs ?? keptMs;
  /** The entry still good for `by` now, else undefined. */
  const current = (key: string, by: KeptBy, at: number) => {
    const found = entries.get(key);
    const ceiling = ceilingOf(by);
    return found && ceiling > 0 && found.stamp === stampOf(by) && at - found.at >= 0 && at - found.at < ceiling ? found : undefined;
  };

  const tagFor = (key: string, entry: Entry) => `"${createHash("sha256").update(`${boot}|${key}|${entry.id}`).digest("base64url").slice(0, 22)}"`;

  const self: FactCache = {
    heard(change) {
      for (const fact of change.facts) {
        const number = itemOf(fact);
        if (number === null) areaVersion.set(fact as Area, (areaVersion.get(fact as Area) ?? 0) + 1);
        else issueVersion.set(number, (issueVersion.get(number) ?? 0) + 1);
      }
    },
    kept<T>(key: string, by: KeptBy, read: () => Promise<T>): Promise<T> {
      if (ceilingOf(by) <= 0) return read();
      const at = now();
      const good = current(key, by, at);
      if (good) {
        // Used now: it moves to the back of the line, which is the last to go.
        entries.delete(key);
        entries.set(key, good);
        return good.answer as Promise<T>;
      }
      const before = entries.get(key);
      // The versions are taken before the read starts: a change announced while it reads makes it stale at once.
      const stamp = stampOf(by);
      const answer = read();
      // The last answer that landed stays readable through `peek` while the new one is on its way.
      const entry: Entry = { id: (made += 1), stamp, at, answer, ...(before?.value ? { value: before.value } : {}) };
      entries.delete(key);
      entries.set(key, entry);
      for (const oldest of entries.keys()) {
        if (entries.size <= most) break;
        entries.delete(oldest);
      }
      answer.then(
        (value) => {
          entry.value = { value, at };
        },
        () => {
          if (entries.get(key) === entry) entries.delete(key);
        },
      );
      return answer;
    },
    peek<T>(key: string) {
      return entries.get(key)?.value as { value: T; at: number } | undefined;
    },
    drop(key) {
      entries.delete(key);
    },
    tagOf(key, by) {
      const good = current(key, by, now());
      return good ? tagFor(key, good) : null;
    },
    async keptTagged<T>(key: string, by: KeptBy, read: () => Promise<T>) {
      const answer = self.kept(key, by, read);
      // The entry that holds this answer, taken before it lands: a later read may replace it meanwhile.
      const entry = entries.get(key);
      const value = await answer;
      const good = current(key, by, now());
      return { value, tag: good && good === entry && good.answer === answer ? tagFor(key, good) : null };
    },
    size: () => entries.size,
  };
  return self;
}
