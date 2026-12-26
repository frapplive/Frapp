"use client";

import type { TenantKind } from "@repo/validation";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useCurrentChapter } from "./use-chapters";

interface KindSource {
  kind?: unknown;
}

/**
 * What a space is, a chapter or a council (`spec/architecture/school-layer.md`
 * § 2.3), from its own read (`GET /v1/chapters/current`), or `null` while that
 * hasn't answered.
 *
 * A read that answered without the field (an API from before councils) is a
 * chapter, and so is one that failed with nothing to go on. Failing open is
 * safe: the API, not this, keeps a council away from chapter routes, and a
 * chapter must never lose its features to a read that failed.
 */
export function resolveTenantKind({
  current,
  currentFailed = false,
}: {
  current?: KindSource | null;
  currentFailed?: boolean;
}): TenantKind | null {
  if (current) return current.kind === "council" ? "council" : "chapter";
  return currentFailed ? "chapter" : null;
}

/**
 * The open space's kind, or `null` while it isn't known. While the live read
 * is out this device's kept copy answers, since a space never changes kind,
 * so a launch doesn't hold a chapter's reads back for it.
 */
function useTenantKind(): TenantKind | null {
  const current = useCurrentChapter();
  const kept = useWhileOut(current, useKeptShell()?.chapter);
  return resolveTenantKind({
    current: current.data ?? kept,
    currentFailed: current.isError && current.data === undefined,
  });
}

/** True only once the open space is known to be a council. */
export function useIsCouncil(): boolean {
  return useTenantKind() === "council";
}

/**
 * True once the open space is known to be a chapter: the gate for a read that
 * only a chapter's routes answer, which refuse a council with 403
 * `chapter.context.invalid`. It waits for the kind rather than guessing, so a
 * council never sends one. A hook that owns such a read asks this itself
 * (#9215), so no screen has to remember to.
 */
export function useServesChapterFeatures(): boolean {
  return useTenantKind() === "chapter";
}
