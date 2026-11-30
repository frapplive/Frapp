/**
 * The shell cache: the last answers a member's dashboard draws itself from,
 * kept per member and per chapter so a revisit paints them before the network
 * answers (#5049, Paul 2026-11-26: "some of this should be cached and queried
 * in layers").
 *
 * Named rows, never the query cache. Each row is one read's last answer,
 * stored under the Supabase auth uid and the chapter id it was fetched under,
 * so there is no key under which another member's or another chapter's answer
 * can be read back (`spec/ui/resilience/caching.md` § Shell cache).
 *
 * Read, never seeded. `ShellCacheSync` reads the rows once per scope and
 * offers them to the few screens that draw from them while their live read is
 * out (`useShellCached`): the account row, the nav, the chapter head, members'
 * names, the Calendar and Activity. Nothing goes into the query cache, because a
 * seeded answer reads as a live one to everything else: a redirect, a module
 * gate or a one-time reopen would act on a week-old answer (the review of
 * #5049 found three that did).
 *
 * What is left out, on purpose: `["user","me"]` (only the name and photo are
 * kept, through their own row), nothing about money (the chapter row keeps
 * its name, logo and branding, not its billing state), nobody else's contact
 * details, no tokens, no messages (chat keeps its own first-chunk cache, and
 * Activity's kept copy drops every row that carries chat text).
 *
 * `localStorage`, not IndexedDB: this sits on the shell path of every route,
 * and Dexie there would cost every page the bundle `first-chunk-wipe.ts`
 * keeps off it; reads are synchronous, so the rows are there in the first
 * effect after hydration; and a clear is a loop over keys that can't be
 * blocked by a second tab.
 */
import type { QueryKey } from "@tanstack/react-query";
import {
  activityKeys,
  currentChapterQueryKey,
  eventsQueryKey,
  keptEventList,
  myPermissionsQueryKey,
  rosterQueryKey,
} from "@repo/hooks";
import {
  KEPT_ROW_MAX_CHARS,
  usableKeptRow,
  type KeptRow,
} from "@repo/hooks/kept-rows";
import {
  removeShellKey,
  SHELL_CACHE_PREFIX,
  shellCacheClosed,
  shellKeys,
  shellStorage,
} from "./shell-cache-clear";

export { SHELL_CACHE_PREFIX, clearShellCache } from "./shell-cache-clear";

/**
 * The build that wrote a row. A row from another build is dropped unread, so
 * a deploy that changes an answer's shape never draws an old one (#6061 step
 * 4): the first visit after a deploy loads live, the next one paints. The
 * release is Vercel's commit SHA (`next.config` derives it); a local build
 * has none and keeps its own rows.
 */
export const SHELL_CACHE_BUILD =
  process.env.NEXT_PUBLIC_SENTRY_RELEASE || "local";

/** A query whose last answer this cache keeps. */
export interface ShellQueryPart {
  name: string;
  /** The key the reading hook uses, for this chapter. */
  key: (chapterId: string) => QueryKey;
  /** The part of the answer worth keeping; the whole answer when omitted. */
  keep?: (data: unknown) => unknown;
}

/**
 * The chapter row: what the chapter head draws, and which modules are on, so
 * the nav doesn't draw a row a switched-off module then takes back. Nothing
 * about billing.
 */
function chapterHead(data: unknown): unknown {
  if (!data || typeof data !== "object") return undefined;
  const row = data as {
    name?: unknown;
    logo_url?: unknown;
    branding?: unknown;
    enabled_modules?: unknown;
  };
  if (typeof row.name !== "string") return undefined;
  const modules = row.enabled_modules;
  return {
    name: row.name,
    logo_url: typeof row.logo_url === "string" ? row.logo_url : null,
    branding: row.branding ?? null,
    enabled_modules:
      modules && typeof modules === "object" && !Array.isArray(modules)
        ? modules
        : null,
  };
}

/** Copies `fields` of `row` that it has; undefined for anything not an object. */
function pick(
  row: unknown,
  fields: readonly string[],
): Record<string, unknown> | undefined {
  if (!row || typeof row !== "object" || Array.isArray(row)) return undefined;
  const source = row as Record<string, unknown>;
  const kept: Record<string, unknown> = {};
  for (const field of fields) {
    if (field in source) kept[field] = source[field];
  }
  return kept;
}

/**
 * The Activity read (`GET /v1/activity`) cut to the member's own lists
 * (#6131). An allowlist, so a field the answer gains later isn't kept until
 * someone decides it may be.
 *
 * Left out, and drawn when the live answer lands: polls (each carries a whole
 * chat message, DMs included), reminders (the message's text), links (URLs
 * and titles posted in chat), chat cards, and the two review lists that hold
 * another member's own words (an extension's reason and AI note, an hours
 * entry's description). Each left-out list is kept empty rather than marked
 * unavailable, so the kept paint says nothing failed.
 */
export function keptActivity(data: unknown): unknown {
  const top = pick(data, [
    "coming_up",
    "minutes",
    "needs_you_count",
    "unavailable",
    "week",
    "unread_since",
  ]);
  const needsYou = pick((data as { needs_you?: unknown } | null)?.needs_you, [
    "tasks",
    "task_confirmations",
  ]);
  const madeByYou = pick(
    (data as { made_by_you?: unknown } | null)?.made_by_you,
    ["tasks", "task_items", "task_items_total", "events"],
  );
  if (!top || !needsYou || !madeByYou) return undefined;
  return {
    ...top,
    needs_you: {
      ...needsYou,
      task_extensions: [],
      hours_approvals: [],
      polls: [],
      cards: [],
    },
    made_by_you: { ...madeByYou, polls: [] },
    links: [],
    reminders: [],
  };
}

/** The queries kept. */
export const SHELL_QUERY_PARTS: readonly ShellQueryPart[] = [
  { name: "roster", key: (c) => rosterQueryKey(c) },
  { name: "permissions", key: (c) => myPermissionsQueryKey(c) },
  { name: "chapter", key: (c) => currentChapterQueryKey(c), keep: chapterHead },
  {
    name: "events",
    key: (c) => eventsQueryKey(c),
    keep: (data) => keptEventList(data),
  },
  { name: "activity", key: (c) => activityKeys.chapter(c), keep: keptActivity },
];

/** The member's own name and photo, the one identity row (never `["user","me"]`). */
export interface ShellIdentity {
  display_name: string | null;
  avatar_url: string | null;
}

/** The part name the identity row is stored under. */
export const IDENTITY_PART = "me";

/** Who and where a row belongs to. */
export interface ShellScope {
  authUserId: string;
  chapterId: string;
}

/**
 * One stored answer. How old, how big and from which build a row may be are
 * the rules both kept-answer caches share (`@repo/hooks` kept-rows).
 */
type StoredRow = KeptRow;

function scopePrefix(scope: ShellScope): string {
  return `${SHELL_CACHE_PREFIX}${scope.authUserId}|${scope.chapterId}|`;
}

function rowKey(scope: ShellScope, part: string): string {
  return `${scopePrefix(scope)}${part}`;
}

/**
 * Keep one answer for this scope. Fails quietly: a full or refused store
 * costs the next visit its head start, never this one anything.
 */
export function writeShellRow(
  scope: ShellScope,
  part: string,
  data: unknown,
  at: number = Date.now(),
): void {
  const store = shellStorage();
  if (!store || data === undefined || shellCacheClosed()) return;
  try {
    const value = JSON.stringify({
      at,
      build: SHELL_CACHE_BUILD,
      data,
    } satisfies StoredRow);
    if (value.length > KEPT_ROW_MAX_CHARS) {
      store.removeItem(rowKey(scope, part));
      return;
    }
    store.setItem(rowKey(scope, part), value);
  } catch {
    // Quota or a refused store: nothing to do.
  }
}

/**
 * This scope's rows, by part, with anything older than
 * `KEPT_ROW_MAX_AGE_MS` dropped. Then every row of another scope is
 * deleted: the read can't reach them (it looks up this scope's keys), so the
 * sweep is hygiene after the paint, as `pruneForeignScopes` is for chat's.
 */
export function readShellRows(
  scope: ShellScope,
  now: number = Date.now(),
): Map<string, StoredRow> {
  const rows = new Map<string, StoredRow>();
  const store = shellStorage();
  if (!store) return rows;
  const mine = scopePrefix(scope);
  for (const key of shellKeys(store)) {
    // Another scope's, or another version's: the read can't reach it.
    if (!key.startsWith(mine)) {
      removeShellKey(store, key);
      continue;
    }
    const part = key.slice(mine.length);
    try {
      const row = JSON.parse(store.getItem(key) ?? "null") as unknown;
      if (!usableKeptRow(row, SHELL_CACHE_BUILD, now)) {
        removeShellKey(store, key);
        continue;
      }
      rows.set(part, row);
    } catch {
      removeShellKey(store, key);
    }
  }
  return rows;
}

/** The identity row's two fields, from a `/v1/users/me` answer. */
export function shellIdentityFrom(user: unknown): ShellIdentity | null {
  if (!user || typeof user !== "object") return null;
  const row = user as { display_name?: unknown; avatar_url?: unknown };
  const name =
    typeof row.display_name === "string" && row.display_name.trim()
      ? row.display_name.trim()
      : null;
  const avatar = typeof row.avatar_url === "string" ? row.avatar_url : null;
  return name || avatar ? { display_name: name, avatar_url: avatar } : null;
}
