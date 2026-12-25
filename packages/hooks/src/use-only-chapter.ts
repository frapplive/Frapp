"use client";

import { useEffect, useRef, useState } from "react";
import type { AppGateMembership } from "./app-gate";

/**
 * A member of one chapter is never asked which: it is opened for them. True
 * while it is on its way, which the app's gate holds for (`chapterSettling`).
 *
 * It is tried once. When it won't open the gate stops holding and asks, with
 * that one chapter to press, whose press tries again and says why it failed.
 */
export function useOpensOnlyChapter({
  memberships,
  chosen,
  select,
}: {
  memberships: readonly AppGateMembership[] | undefined;
  /** One is open already, or it isn't known yet whether one is. */
  chosen: boolean;
  /** False: it isn't open. */
  select: (chapterId: string) => Promise<boolean>;
}): boolean {
  const only =
    !chosen && memberships?.length === 1
      ? (memberships[0]?.chapter_id ?? null)
      : null;
  const tried = useRef<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!only || tried.current === only) return;
    tried.current = only;
    void select(only).then((opened) => {
      if (!opened) setFailed(only);
    });
  }, [only, select]);
  return only !== null && failed !== only;
}
