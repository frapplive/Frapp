"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CachedRosterProvider } from "@repo/hooks";
import {
  KeptShellContextProvider,
  keptShellFrom,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { captureException } from "@sentry/nextjs";
import { onFetchedAnswer, type FetchedAnswer } from "./fetched-answers";
import {
  onShellCacheDrop,
  pruneOtherMembers,
  reopenShellCache,
} from "./shell-cache-clear";
import { IDENTITY_PART, readShellRows, shellIdentityFrom } from "./shell-cache";

/** The rows read for one scope, and the scope they belong to. */
interface ShellSnapshot {
  scope: string;
  kept: KeptShell;
  roster: unknown;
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
    // What is kept of each answer names every kept page's read, so its code
    // comes once someone is signed in, and answers wait for it here.
    const early: FetchedAnswer[] = [];
    let stop = onFetchedAnswer(queryClient, (answer) => early.push(answer));
    let left = false;
    import("./keep-shell-answers").then(
      ({ keepShellAnswers }) => {
        if (left) return;
        stop();
        stop = keepShellAnswers(queryClient, scope, early);
      },
      (error: unknown) => {
        stop();
        captureException(error);
      },
    );
    return () => {
      left = true;
      stop();
    };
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
