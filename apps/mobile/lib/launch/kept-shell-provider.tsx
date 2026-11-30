import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { CachedRosterProvider } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import { firstPaintGeneration } from "./first-paint-cache";
import { keepShellAnswers, readKeptShell, type KeptShell } from "./kept-shell";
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
}

const KeptShellContext = createContext<KeptShell | null>(null);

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
 * `CachedRosterProvider`, and the events to the Calendar
 * ({@link useKeptEvents}). Mounted inside `FrappProvider`, above every screen.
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
      (kept) => {
        if (!cancelled) {
          setSnapshot({
            scope: `${authUserId}|${chapterId}`,
            generation,
            kept,
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [authUserId, chapterId]);

  const kept =
    snapshot &&
    snapshot.scope === scopeKey &&
    snapshot.generation === firstPaintGeneration()
      ? snapshot.kept
      : null;
  const roster = (kept?.roster as RosterRow[] | undefined) ?? null;
  return (
    <KeptShellContext.Provider value={kept}>
      <CachedRosterProvider value={roster}>{children}</CachedRosterProvider>
    </KeptShellContext.Provider>
  );
}

/**
 * Keeps the roster and events answers for the next launch. Mounted in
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
 * The Calendar's events as this phone last read them for this member and
 * chapter, cut to what the list draws, or null. For drawing only, while
 * `useEvents` has no answer yet: never over a failed read, and never handed to
 * an editor or a menu, which act on the live row.
 */
export function useKeptEvents(): unknown[] | null {
  return useContext(KeptShellContext)?.events ?? null;
}
