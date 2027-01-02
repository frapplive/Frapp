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
 * What {@link useLeaveUnopened} is told once the suggestion a form is filled
 * in from was decided while it was open. Who decided it here has just been
 * told so where they pressed.
 */
export const leavesDecided = (decided: SuggestionDecided): string | boolean =>
  decided === "elsewhere" ? LAST_YEAR_COPY.gone : decided === "here";

/**
 * Leaves a form its address opened that can't open, or can't be made any
 * more, back to where it was opened from: `line` says why, and a viewer who may not use it is told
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
