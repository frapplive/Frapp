import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryClient, QueryKey, Query } from "@tanstack/react-query";
import { eventsQueryKey, keptEventList, rosterQueryKey } from "@repo/hooks";
import { firstPaintGeneration, firstPaintKey } from "./first-paint-cache";

/**
 * The phone's shell rows: the last roster and Calendar events a member's
 * phone read, kept per member and per chapter so a cold launch names people
 * and draws the Calendar before the network answers (#6061 step 4, the
 * phone's half; web's is `apps/web/lib/shell-cache/`, #5049).
 *
 * **Read, never seeded**, as web's are and unlike chat's first paint
 * (`first-paint-cache.ts`). `KeptShellProvider` reads them once per scope and
 * offers them to the surfaces that draw from them while their live read is
 * out: members' names wherever `useMemberDisplayNames` reads them
 * (`CachedRosterProvider` in `@repo/hooks`), and the Calendar's month. Nothing
 * goes into the query cache, so nothing that decides (a module gate, a
 * permission check, an editor that saves what it was handed) can act on a
 * kept answer.
 *
 * **What is kept:** the roster (names, photos, role colours; no contact
 * details), and the events list cut to what a calendar list draws
 * (`keptEventList`): no notes, agenda, description, attachments or check-in
 * zone.
 *
 * **Keying is the boundary.** Rows are filed under the Supabase auth uid and
 * the chapter they were fetched for (`firstPaintKey`), so there is no key
 * under which another member's or another chapter's answer comes back. Sign-out
 * and an account swap delete them with the rest of the first-paint rows
 * (`clearProductQueryCache` → `forgetFirstPaint`), and drop any write still
 * pending (the shared generation).
 *
 * **Versioned per build.** A row records the build that wrote it
 * ({@link keptShellBuild}: the native version and build, and the over-the-air
 * update running), and a row from another build is dropped unread, so a new
 * build never draws an old shape: the first launch after an update loads live.
 *
 * Every entry point swallows: a failure costs one ordinary launch.
 */

/** A row older than this is dropped unread, as web's shell rows are. */
export const KEPT_SHELL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A row bigger than this isn't kept. The answers here are a few kilobytes to
 * a few hundred; a chapter whose events list outgrows this loads it live.
 */
export const KEPT_SHELL_MAX_ROW_CHARS = 500_000;

/** How long an unchanged answer goes before its row is written again. */
const REWRITE_AFTER_MS = 60 * 60 * 1000;

export type KeptShellPartName = "roster" | "events";

interface KeptShellPart {
  name: KeptShellPartName;
  /** The key the reading hook uses, for this chapter. */
  key: (chapterId: string) => QueryKey;
  /** The part of the answer worth keeping. */
  keep: (data: unknown) => unknown[] | undefined;
}

export const KEPT_SHELL_PARTS: readonly KeptShellPart[] = [
  {
    name: "roster",
    key: (chapterId) => rosterQueryKey(chapterId),
    keep: (data) => (Array.isArray(data) ? data : undefined),
  },
  {
    name: "events",
    key: (chapterId) => eventsQueryKey(chapterId),
    keep: (data) => keptEventList(data),
  },
];

export type KeptShell = Partial<Record<KeptShellPartName, unknown[]>>;

interface StoredRow {
  at: number;
  build: string;
  data: unknown;
}

/** Who and where a row belongs to, and which build is reading or writing. */
export interface KeptShellScope {
  authUserId: string;
  chapterId: string;
  build: string;
}

/** This scope's rows, with stale, foreign-build and broken ones dropped. */
export async function readKeptShell(
  scope: KeptShellScope,
  now: number = Date.now(),
): Promise<KeptShell> {
  const kept: KeptShell = {};
  try {
    const rows = await AsyncStorage.multiGet(
      KEPT_SHELL_PARTS.map((part) =>
        firstPaintKey(scope.authUserId, scope.chapterId, part.name),
      ),
    );
    rows.forEach(([, raw], index) => {
      const part = KEPT_SHELL_PARTS[index];
      if (!part || !raw) return;
      try {
        const row = JSON.parse(raw) as Partial<StoredRow> | null;
        if (
          !row ||
          typeof row.at !== "number" ||
          row.build !== scope.build ||
          row.at > now + 60_000 ||
          now - row.at > KEPT_SHELL_MAX_AGE_MS ||
          !Array.isArray(row.data)
        ) {
          return;
        }
        kept[part.name] = row.data;
      } catch {
        // A broken row reads as none; the next answer replaces it.
      }
    });
  } catch {
    return {};
  }
  return kept;
}

/** Keep one answer, unless the scope it started under has been forgotten. */
export function writeKeptShellRow(
  writeGeneration: number,
  scope: KeptShellScope,
  part: KeptShellPartName,
  data: unknown[],
  at: number,
): void {
  if (writeGeneration !== firstPaintGeneration()) return;
  const key = firstPaintKey(scope.authUserId, scope.chapterId, part);
  void Promise.resolve()
    .then(() => {
      const value = JSON.stringify({
        at,
        build: scope.build,
        data,
      } satisfies StoredRow);
      if (value.length > KEPT_SHELL_MAX_ROW_CHARS) {
        return AsyncStorage.removeItem(key);
      }
      // Checked again: sign-out may have run while this waited its turn.
      if (writeGeneration !== firstPaintGeneration()) return;
      return AsyncStorage.setItem(key, value);
    })
    .catch(() => undefined);
}

/** Same key, element by element (these keys are flat strings and nulls). */
function sameKey(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((part, i) => part === b[i]);
}

/**
 * Keeps each fetched answer for the next launch, and returns the unsubscribe.
 *
 * Only an answer whose fetch started under this scope is kept (the query
 * cache can still hold the outgoing scope's answers for a moment after a
 * switch, the reason `use-first-paint-cache-runtime.ts` gives), only a fetch's
 * own answer (`manual` writes, which optimistic updates are, are not), only
 * for a key built for the current chapter, and only while that query is still
 * in the cache. A refetch whose answer didn't change keeps the same object
 * (structural sharing), so it isn't written again except to move the row's age
 * on once an hour.
 */
export function keepShellAnswers(
  queryClient: QueryClient,
  scope: KeptShellScope,
): () => void {
  const cache = queryClient.getQueryCache();
  const generation = firstPaintGeneration();
  const fetched = new WeakSet<Query>();
  const written = new Map<KeptShellPartName, { data: unknown; at: number }>();
  return cache.subscribe((event) => {
    if (event.type !== "updated") return;
    const { query, action } = event;
    if (action.type === "fetch") {
      fetched.add(query);
      return;
    }
    if (action.type !== "success" || action.manual) return;
    if (!fetched.has(query) || cache.get(query.queryHash) !== query) return;
    const part = KEPT_SHELL_PARTS.find((candidate) =>
      sameKey(query.queryKey, candidate.key(scope.chapterId)),
    );
    if (!part) return;
    const answer = query.state.data;
    const now = Date.now();
    const last = written.get(part.name);
    if (last && last.data === answer && now - last.at < REWRITE_AFTER_MS) {
      return;
    }
    const data = part.keep(answer);
    if (!data) return;
    written.set(part.name, { data: answer, at: now });
    writeKeptShellRow(
      generation,
      scope,
      part.name,
      data,
      query.state.dataUpdatedAt || now,
    );
  });
}
