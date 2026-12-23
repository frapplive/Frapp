import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { CachedRosterProvider } from "@repo/hooks";
import type { HomeHeights } from "@repo/hooks/home-places";
import {
  KEPT_HOME_PART,
  KEPT_OPEN_PART,
  KeptShellContextProvider,
  keptShellFrom,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { useAuthSession } from "@/lib/auth-session";
import { forgetKeptOnPhone } from "@/lib/query-client";
import { firstPaintGeneration } from "./first-paint-cache";
import {
  keepShellAnswers,
  readKeptShell,
  writeKeptShellRow,
} from "./kept-shell";
import { keptShellBuild } from "./kept-shell-build";

type RosterRow = components["schemas"]["MemberRosterEntryDto"];

/**
 * The rows read for one scope, the scope they were read for, and the
 * first-paint generation they were read under: sign-out bumps it, so a
 * snapshot from before a sign-out is never offered after it, even to the same
 * member signing back in to the same chapter.
 */
interface KeptSnapshot {
  scope: string;
  generation: number;
  kept: KeptShell;
  roster: RosterRow[] | null;
}

/**
 * The member's auth uid and chapter, both or neither: the scope both halves
 * of the shell rows are filed under.
 */
function useKeptShellScope(): [string, string] | [null, null] {
  const { status, userId, chapterId, isChapterResolving } = useAuthSession();
  if (status !== "authenticated" || !userId || !chapterId || isChapterResolving)
    return [null, null];
  return [userId, chapterId];
}

/** Read once per launch: a running process never changes its build. */
let build: string | null = null;
function currentBuild(): string {
  build ??= keptShellBuild();
  return build;
}

/**
 * Reads the shell rows for the signed-in member's chapter once, and offers
 * them to the surfaces that draw from them while their live read is out
 * (`kept-shell.ts`): the roster to `useMemberDisplayNames`, through
 * `CachedRosterProvider`, and the rest to whatever draws from `useKeptShell`.
 * The member's own row isn't among them: the phone keeps it whole and seeds it
 * (`first-paint-cache.ts`). Mounted inside `FrappProvider`, above every screen.
 *
 * The rows are disowned the moment the scope moves or the member signs out,
 * before the next read answers, so a chapter switch never draws the other
 * chapter's names and a sign-out never leaves rows it deleted on screen.
 */
export function KeptShellProvider({ children }: { children: ReactNode }) {
  const [authUserId, chapterId] = useKeptShellScope();
  const scopeKey = authUserId ? `${authUserId}|${chapterId}` : null;
  const [snapshot, setSnapshot] = useState<KeptSnapshot | null>(null);

  useEffect(() => {
    if (!authUserId || !chapterId) return;
    let cancelled = false;
    const generation = firstPaintGeneration();
    void readKeptShell({ authUserId, chapterId, build: currentBuild() }).then(
      (rows) => {
        if (!cancelled) {
          setSnapshot({
            scope: `${authUserId}|${chapterId}`,
            generation,
            kept: keptShellFrom((part) => rows[part], null),
            roster: Array.isArray(rows.roster)
              ? (rows.roster as RosterRow[])
              : null,
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [authUserId, chapterId]);

  const current =
    snapshot &&
    snapshot.scope === scopeKey &&
    snapshot.generation === firstPaintGeneration()
      ? snapshot
      : null;
  return (
    <KeptShellContextProvider value={current?.kept ?? null}>
      <CachedRosterProvider value={current?.roster ?? null}>
        {children}
      </CachedRosterProvider>
    </KeptShellContextProvider>
  );
}

/**
 * Keeps the shell's answers for the next launch. Mounted in
 * `components/app-runtime.tsx` right after the first-paint runtime, so its
 * query cache listener is in place before any screen starts a fetch in the
 * same commit: it keeps only answers whose fetch it saw start.
 */
export function useKeptShellRuntime(): void {
  const queryClient = useQueryClient();
  const [authUserId, chapterId] = useKeptShellScope();
  useEffect(() => {
    if (!authUserId || !chapterId) return;
    return keepShellAnswers(queryClient, {
      authUserId,
      chapterId,
      build: currentBuild(),
    });
  }, [queryClient, authUserId, chapterId]);
}

/**
 * The gate's two hands on what this phone keeps (#8691), as web's
 * `useKeptCopy` is.
 *
 * `keepOpen` records whether the gate opened the app for this member and
 * chapter, which is what lets the next launch draw from the kept copy.
 * `forget` deletes everything kept, chat's copy and photos included, and
 * drops from memory what nothing on screen reads: for a member the check says has lost
 * the chapter.
 */
export function useKeptCopy(): {
  keepOpen: (open: boolean) => void;
  forget: () => void;
} {
  const queryClient = useQueryClient();
  const [authUserId, chapterId] = useKeptShellScope();
  const keepOpen = useCallback(
    (open: boolean) => {
      if (!authUserId || !chapterId) return;
      writeKeptShellRow(
        firstPaintGeneration(),
        { authUserId, chapterId, build: currentBuild() },
        KEPT_OPEN_PART,
        open,
        Date.now(),
      );
    },
    [authUserId, chapterId],
  );
  const forget = useCallback(() => {
    forgetKeptOnPhone();
    queryClient.removeQueries({ type: "inactive" });
  }, [queryClient]);
  return useMemo(() => ({ keepOpen, forget }), [keepOpen, forget]);
}

/** Keeps how tall the sections over the channels were, for the next launch. */
export function useKeepHomeHeights(): (heights: HomeHeights) => void {
  const [authUserId, chapterId] = useKeptShellScope();
  return useCallback(
    (heights) => {
      if (!authUserId || !chapterId) return;
      writeKeptShellRow(
        firstPaintGeneration(),
        { authUserId, chapterId, build: currentBuild() },
        KEPT_HOME_PART,
        heights,
        Date.now(),
      );
    },
    [authUserId, chapterId],
  );
}
