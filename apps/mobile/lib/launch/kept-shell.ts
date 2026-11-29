import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryClient, QueryKey, Query } from "@tanstack/react-query";
import { eventsQueryKey, keptEventList, rosterQueryKey } from "@repo/hooks";
import {
  KEPT_ROW_MAX_CHARS,
  createKeptRowRewriteGate,
  sameQueryKey,
  usableKeptRow,
  type KeptRow,
} from "@repo/hooks/kept-rows";
import {
  FIRST_PAINT_PREFIX,
  firstPaintGeneration,
  firstPaintKey,
} from "./first-paint-cache";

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
 * under which another member's or another chapter's answer comes back.
 *
 * **Clearing is hygiene on top.** Sign-out and an account swap delete them
 * with the rest of the first-paint rows (`clearProductQueryCache` →
 * `forgetFirstPaint`) and drop any write still pending (the shared
 * generation). Each read also deletes every shell row that isn't this
 * scope's (another chapter's, after a switch) and this scope's own rows that
 * are stale or from another build, as web's read does.
 *
 * **Versioned per build.** A row records the build that wrote it
 * ({@link keptShellBuild}: the native version and build, and the over-the-air
 * update running), and a row from another build is dropped unread, so a new
 * build never draws an old shape: the first launch after an update loads live.
 * How old, how big and from which build a row may be are the rules web's shell
 * cache follows too (`@repo/hooks` kept-rows).
 *
 * Every entry point swallows: a failure costs one ordinary launch.
 */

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

/** Who and where a row belongs to, and which build is reading or writing. */
export interface KeptShellScope {
  authUserId: string;
  chapterId: string;
  build: string;
}

/** Whether `key` is a shell row of any scope (`<prefix><uid>.<chapter>.<part>`). */
function isShellKey(key: string): boolean {
  return (
    key.startsWith(FIRST_PAINT_PREFIX) &&
    KEPT_SHELL_PARTS.some((part) => key.endsWith(`.${part.name}`))
  );
}

/**
 * This scope's rows, with stale, foreign-build and broken ones dropped. Then
 * the hygiene sweep: every shell row that isn't this scope's is deleted, and
 * so is each of this scope's that couldn't be drawn. The read can't reach the
 * others (it looks up this scope's keys), so the sweep runs after it and its
 * failure costs nothing.
 */
export async function readKeptShell(
  scope: KeptShellScope,
  now: number = Date.now(),
): Promise<KeptShell> {
  const kept: KeptShell = {};
  const mine = KEPT_SHELL_PARTS.map((part) =>
    firstPaintKey(scope.authUserId, scope.chapterId, part.name),
  );
  const drop: string[] = [];
  try {
    const rows = await AsyncStorage.multiGet(mine);
    rows.forEach(([key, raw], index) => {
      const part = KEPT_SHELL_PARTS[index];
      if (!part || !raw) return;
      let row: unknown = null;
      try {
        row = JSON.parse(raw);
      } catch {
        // A broken row reads as none, and goes.
      }
      if (
        usableKeptRow(row, scope.build, now) &&
        Array.isArray((row as KeptRow).data)
      ) {
        kept[part.name] = (row as KeptRow).data as unknown[];
      } else {
        drop.push(key);
      }
    });
  } catch {
    return {};
  }
  void Promise.resolve()
    .then(() => AsyncStorage.getAllKeys())
    .then((keys) =>
      Promise.all(
        [
          ...drop,
          ...keys.filter((key) => isShellKey(key) && !mine.includes(key)),
        ].map((key) => AsyncStorage.removeItem(key)),
      ),
    )
    .catch(() => undefined);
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
      // Checked again: sign-out may have run while this waited its turn.
      if (writeGeneration !== firstPaintGeneration()) return;
      const value = JSON.stringify({
        at,
        build: scope.build,
        data,
      } satisfies KeptRow);
      if (value.length > KEPT_ROW_MAX_CHARS) {
        return AsyncStorage.removeItem(key);
      }
      return AsyncStorage.setItem(key, value);
    })
    .catch(() => undefined);
}

/**
 * Keeps each fetched answer for the next launch, and returns the unsubscribe.
 *
 * Only an answer whose fetch started under this scope is kept (the query
 * cache can still hold the outgoing scope's answers for a moment after a
 * switch, the reason `use-first-paint-cache-runtime.ts` gives), only a fetch's
 * own answer (`manual` writes, which optimistic updates are, are not), only
 * for a key built for the current chapter, and only while that query is still
 * in the cache. An unchanged refetch isn't written again, except to move the
 * row's age on (`createKeptRowRewriteGate`).
 */
export function keepShellAnswers(
  queryClient: QueryClient,
  scope: KeptShellScope,
): () => void {
  const cache = queryClient.getQueryCache();
  const generation = firstPaintGeneration();
  const fetched = new WeakSet<Query>();
  const rewrite = createKeptRowRewriteGate();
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
      sameQueryKey(query.queryKey, candidate.key(scope.chapterId)),
    );
    if (!part) return;
    const answer = query.state.data;
    const now = Date.now();
    const data = part.keep(answer);
    if (!data || !rewrite(part.name, answer, now)) return;
    writeKeptShellRow(
      generation,
      scope,
      part.name,
      data,
      query.state.dataUpdatedAt || now,
    );
  });
}
