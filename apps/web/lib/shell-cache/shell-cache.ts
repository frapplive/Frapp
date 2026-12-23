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
 * offers them to what draws from them while its live read is out
 * (`useKeptShell` in `@repo/hooks`, which lists the parts for both apps): the
 * account row, the nav, the chapter's name and colour, members' names and the
 * Calendar. Nothing goes into the query cache, because a seeded answer reads
 * as a live one to everything else: a redirect, a module gate or a one-time
 * reopen would act on a week-old answer (the review of #5049 found three that
 * did).
 *
 * What is left out, on purpose: `["user","me"]` (only the id, name and photo
 * are kept, through their own row), nothing about money (the chapter row
 * keeps no billing state), nobody else's contact details, no tokens, no
 * messages (chat keeps its own first-chunk cache).
 *
 * `localStorage`, not IndexedDB: this sits on the shell path of every route,
 * and Dexie there would cost every page the bundle `first-chunk-wipe.ts`
 * keeps off it; reads are synchronous, so the rows are there in the first
 * effect after hydration; and a clear is a loop over keys that can't be
 * blocked by a second tab.
 */
import { keptRowBuild, type KeptMe } from "@repo/hooks/kept-shell";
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
 * has none and keeps its own rows. The sections' heights are the exception
 * (`keptRowBuild`).
 */
export const SHELL_CACHE_BUILD =
  process.env.NEXT_PUBLIC_SENTRY_RELEASE || "local";

/** The part name the identity row is stored under (never `["user","me"]`). */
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
      if (!usableKeptRow(row, keptRowBuild(part, SHELL_CACHE_BUILD), now)) {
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

/** The identity row, from a `/v1/users/me` answer: id, name and photo only. */
export function shellIdentityFrom(user: unknown): KeptMe | null {
  if (!user || typeof user !== "object") return null;
  const row = user as {
    id?: unknown;
    display_name?: unknown;
    avatar_url?: unknown;
  };
  const name =
    typeof row.display_name === "string" && row.display_name.trim()
      ? row.display_name.trim()
      : null;
  const avatar = typeof row.avatar_url === "string" ? row.avatar_url : null;
  const id = typeof row.id === "string" && row.id ? row.id : null;
  return id || name || avatar
    ? { id, display_name: name, avatar_url: avatar }
    : null;
}
