"use client";

import { useEffect, useEffectEvent } from "react";
import type { SuggestionDecided } from "@repo/hooks/use-ai-suggestions";
import { LAST_YEAR_COPY, LOADING_WORDS } from "@repo/validation";
import { Skeleton, SkeletonLine, SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { useAddress } from "./use-address";

/** What shows while a form reads what fills it, or who may use it. */
export function OpeningForm({ heading }: { heading: string }) {
  return (
    <Pane aria-label={heading}>
      <PaneHeader title={heading} compact />
      <PaneBody>
        <Skeleton label={LOADING_WORDS.label}>
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      </PaneBody>
    </Pane>
  );
}

/**
 * Answers the suggestion a form is filled in from being decided while the
 * form is open. Decided here, the form leaves: the member has just been told
 * so where they pressed. Decided by someone else, that is said and the form
 * stays, because the suggestion's row is gone and nothing else would open
 * what was typed again.
 */
export function useSuggestionAnswered(decided: SuggestionDecided): void {
  useLeaveUnopened(decided === "here");
  const elsewhere = decided === "elsewhere";
  useEffect(() => {
    if (!elsewhere) return;
    errorToast({ line: LAST_YEAR_COPY.gone, track: "opening-form: decided" });
  }, [elsewhere]);
}

/**
 * Leaves a form its address opened that can't open, back to where it was
 * opened from: a line says why, and a viewer who may not use it is told
 * nothing (`true`), as no button offered it.
 */
export function useLeaveUnopened(cant: string | boolean | null): void {
  const { finish } = useAddress();
  const onCant = useEffectEvent(() => {
    if (typeof cant === "string") {
      errorToast({ line: cant, track: "opening-form: line" });
    }
    finish();
  });
  const leaves = Boolean(cant);
  useEffect(() => {
    if (leaves) onCant();
  }, [leaves]);
}
