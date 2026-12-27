import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryClient, Query } from "@tanstack/react-query";
import {
  KEPT_HOME_PART,
  KEPT_OPEN_PART,
  keptRowBuild,
  type KeptOwnPart,
  type KeptShellPartName,
} from "@repo/hooks/kept-shell";
import { KEPT_SHELL_PARTS } from "@repo/hooks/kept-shell-parts";
import { currentUserIdOf } from "@repo/hooks/use-user";
import {
  KEPT_ROW_MAX_CHARS,
  createKeptRowRewriteGate,
  sameQueryKey,
  usableKeptRow,
  type KeptRow,
} from "@repo/hooks/kept-rows";
import { firstPaintGeneration, firstPaintKey } from "./first-paint-cache";

/**
 * The phone's shell rows: what a member's phone last read of the chapter,
 * its people, its Calendar and their own places in it, kept per member and
 * per chapter so a cold launch draws them before the network answers (#6061
 * step 4 and #8691, the phone's half; web's is `apps/web/lib/shell-cache/`,
 * #5049). The parts are one list for both apps (`kept-shell-parts.ts`
 * in `@repo/hooks`).
 *
 * **Read, never seeded**, as web's are and unlike chat's first paint
 * (`first-paint-cache.ts`). `KeptShellProvider` reads them once per scope and
 * offers them to the surfaces that draw from them while their live read is
 * out: members' names wherever `useMemberDisplayNames` reads them
 * (`CachedRosterProvider` in `@repo/hooks`), and the chapter's name and
 * colour, the tabs, the channel list's sections and the Calendar
 * (`useKeptShell`). Nothing goes into the query cache, so nothing that decides (a module gate, a
 * permission check, an editor that saves what it was handed) can act on a
 * kept answer, except whether the space is a chapter or a council, which never
 * changes (`useTenantKind`).
 *
 * **What is kept:** the roster (names, photos, role colours; no contact
 * details), the events list cut to what a calendar list draws
 * (`keptEventList`): no notes, agenda, description, attachments or check-in
 * zone; the chapter's name, look and modules, nothing about billing; the
 * member's own permissions, roles and channel-list arrangement; their open
 * tasks and the ones they gave, as the Calendar draws them (`keptCalendarTasks`); the channel
 * categories' names and order; whether the gate opened the app; and how tall the sections
 * over the channel list were.
 *
 * **Keying is the boundary.** Rows are filed under the Supabase auth uid and
 * the chapter they were fetched for (`firstPaintKey`), so there is no key
 * under which another member's or another chapter's answer comes back.
 *
 * **Clearing is hygiene on top.** Sign-out and an account swap delete them
 * with the rest of the first-paint rows (`clearProductQueryCache` →
 * `forgetFirstPaint`) and drop any write still pending (the shared
 * generation). Another chapter's rows go when a scope starts
 * (`sweepOtherScopes`), and each read deletes this scope's own rows that are
 * stale or from another build, as web's read does.
 *
 * **Versioned per build.** A row records the build that wrote it
 * ({@link keptShellBuild}: the native version and build, and the over-the-air
 * update running), and a row from another build is dropped unread, so a new
 * build never draws an old shape: the first launch after an update loads live.
 * The sections' heights are the exception (`keptRowBuild`).
 * How old, how big and from which build a row may be are the rules web's shell
 * cache follows too (`@repo/hooks` kept-rows).
 *
 * Every entry point swallows: a failure costs one ordinary launch.
 */

/**
 * Every row kept: the shared parts, whether the gate opened the app, and how
 * tall the sections over the channels were.
 */
type KeptRowName = KeptShellPartName | KeptOwnPart;

const ROW_NAMES: readonly KeptRowName[] = [
  ...KEPT_SHELL_PARTS.map((part) => part.name),
  KEPT_OPEN_PART,
  KEPT_HOME_PART,
];

/** What was kept, by part. */
export type KeptShellRows = Partial<Record<KeptRowName, unknown>>;

/** Who and where a row belongs to, and which build is reading or writing. */
export interface KeptShellScope {
  authUserId: string;
  chapterId: string;
  build: string;
}

/**
 * This scope's rows. Stale, foreign-build and broken ones are dropped unread
 * and deleted after the read, where a failure costs nothing.
 */
export async function readKeptShell(
  scope: KeptShellScope,
  now: number = Date.now(),
): Promise<KeptShellRows> {
  const kept: KeptShellRows = {};
  const mine = ROW_NAMES.map((name) =>
    firstPaintKey(scope.authUserId, scope.chapterId, name),
  );
  const drop: string[] = [];
  try {
    const rows = await AsyncStorage.multiGet(mine);
    rows.forEach(([key, raw], index) => {
      const name = ROW_NAMES[index];
      if (!name || !raw) return;
      let row: unknown = null;
      try {
        row = JSON.parse(raw);
      } catch {
        // A broken row reads as none, and goes.
      }
      if (usableKeptRow(row, keptRowBuild(name, scope.build), now)) {
        kept[name] = row.data;
      } else {
        drop.push(key);
      }
    });
  } catch {
    return {};
  }
  void Promise.resolve()
    .then(() => Promise.all(drop.map((key) => AsyncStorage.removeItem(key))))
    .catch(() => undefined);
  return kept;
}

/** Keep one answer, unless the scope it started under has been forgotten. */
export function writeKeptShellRow(
  writeGeneration: number,
  scope: KeptShellScope,
  part: KeptRowName,
  data: unknown,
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
    const data = part.keep(
      answer,
      scope.chapterId,
      currentUserIdOf(queryClient.getQueryData(["user", "me"])),
    );
    if (data === undefined || !rewrite(part.name, answer, now)) return;
    writeKeptShellRow(
      generation,
      scope,
      part.name,
      data,
      query.state.dataUpdatedAt || now,
    );
  });
}
