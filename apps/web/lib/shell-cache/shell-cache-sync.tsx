"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { CachedRosterProvider } from "@repo/hooks";
import {
  KeptShellContextProvider,
  keptShellFrom,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { KEPT_SHELL_PARTS } from "@repo/hooks/kept-shell-parts";
import { currentUserIdOf } from "@repo/hooks/use-user";
import { createKeptRowRewriteGate, sameQueryKey } from "@repo/hooks/kept-rows";
import {
  onShellCacheDrop,
  pruneOtherMembers,
  reopenShellCache,
} from "./shell-cache-clear";
import {
  IDENTITY_PART,
  readShellRows,
  shellIdentityFrom,
  writeShellRow,
  type ShellScope,
} from "./shell-cache";

/** The rows read for one scope, and the scope they belong to. */
interface ShellSnapshot {
  scope: string;
  kept: KeptShell;
  roster: unknown;
}

/**
 * Keeps each fetched answer for the next visit. Only a fetch's own answer is
 * kept (`manual` writes and optimistic updates are not), only for a key built
 * for the current chapter, and only while that query is still in the cache:
 * an identity change clears the cache first, so a fetch that lands after it
 * belongs to nobody here and is dropped. Sign-out closes the store
 * (`closeShellCache`), so an answer landing during the sign-out round trip
 * isn't written back either.
 */
export function keepShellAnswers(
  queryClient: QueryClient,
  scope: ShellScope,
): () => void {
  const cache = queryClient.getQueryCache();
  // An unchanged refetch isn't written again, except to move its age on.
  const rewrite = createKeptRowRewriteGate();
  const keep = (part: string, answer: unknown, data: unknown) => {
    const now = Date.now();
    if (rewrite(part, answer, now)) writeShellRow(scope, part, data, now);
  };
  return cache.subscribe((event) => {
    if (event.type !== "updated") return;
    const action = event.action;
    if (action.type !== "success" || action.manual) return;
    const query = event.query;
    if (cache.get(query.queryHash) !== query) return;
    const key = query.queryKey;
    if (sameQueryKey(key, ["user", "me"])) {
      const identity = shellIdentityFrom(query.state.data);
      if (identity) keep(IDENTITY_PART, query.state.data, identity);
      return;
    }
    const part = KEPT_SHELL_PARTS.find((p) =>
      sameQueryKey(key, p.key(scope.chapterId)),
    );
    if (!part) return;
    const kept = part.keep(
      query.state.data,
      scope.chapterId,
      currentUserIdOf(queryClient.getQueryData(["user", "me"])),
    );
    if (kept !== undefined) keep(part.name, query.state.data, kept);
  });
}

/**
 * Reads the shell cache for the signed-in member's chapter once, offers it to
 * the screens that draw from it, and keeps fetched answers for next time.
 * Mounted inside `FrappProvider`, which owns both halves of the scope and
 * clears every row when either changes.
 */
export function ShellCacheSync({
  authUserId,
  chapterId,
  children,
}: {
  authUserId: string | null;
  chapterId: string | null;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [snapshot, setSnapshot] = useState<ShellSnapshot | null>(null);
  const scopeKey =
    authUserId && chapterId ? `${authUserId}|${chapterId}` : null;

  useEffect(() => {
    if (authUserId) pruneOtherMembers(authUserId);
  }, [authUserId]);
  useEffect(() => onShellCacheDrop(() => setSnapshot(null)), []);

  useEffect(() => {
    if (!authUserId || !chapterId) return;
    const scope = { authUserId, chapterId };
    // A member signed in again in this tab: writes resume for them.
    reopenShellCache();
    const rows = readShellRows(scope);
    const kept = keptShellFrom(
      (part) => rows.get(part)?.data,
      shellIdentityFrom(rows.get(IDENTITY_PART)?.data),
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only in the browser, after hydration; reading it in render would mismatch the server's markup
    setSnapshot({
      scope: `${authUserId}|${chapterId}`,
      kept,
      roster: rows.get("roster")?.data,
    });
    return keepShellAnswers(queryClient, scope);
  }, [authUserId, chapterId, queryClient]);

  // Disowned the moment the scope moves, before the next read runs.
  const value = snapshot && snapshot.scope === scopeKey ? snapshot : null;
  const roster = value?.roster;
  return (
    <KeptShellContextProvider value={value?.kept ?? null}>
      <CachedRosterProvider value={Array.isArray(roster) ? roster : null}>
        {children}
      </CachedRosterProvider>
    </KeptShellContextProvider>
  );
}
