"use client";

import {
  COUNCIL_PROFILES,
  isCouncilType,
  type TenantKind,
} from "@repo/validation";
import { useKeptShell } from "./kept-shell";
import {
  useCurrentChapter,
  type ChapterMembershipSummary,
} from "./use-chapters";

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
 * The open space's kind, or `null` while it isn't known. Until the live read
 * answers, and when it fails, this device's kept copy does: a space never
 * changes kind, so an old answer is as good as a new one.
 */
export function useTenantKind(): TenantKind | null {
  const current = useCurrentChapter();
  const kept = useKeptShell()?.chapter;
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

/**
 * A row's second line: a chapter's school, or a council's type before its
 * school ("Interfraternity Council · Rensselaer Polytechnic Institute"), so
 * a council reads as one beside the member's chapters (#5933). A council
 * named for its type says it already, so only its school is under it.
 */
export function tenantRowBody(membership: ChapterMembershipSummary): string {
  const { chapter } = membership;
  const type = chapter.council_type;
  if (membership.kind !== "council" || !isCouncilType(type)) {
    return chapter.university;
  }
  const { label } = COUNCIL_PROFILES[type];
  if (chapter.name.toLowerCase().includes(label.toLowerCase())) {
    return chapter.university;
  }
  return [label, chapter.university].filter(Boolean).join(" · ");
}
