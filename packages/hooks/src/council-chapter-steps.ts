"use client";

import { useRef, useState } from "react";
import { COUNCIL_CHAPTERS_COPY } from "@repo/validation";
import {
  COUNCIL_CHAPTER_ASKS,
  affiliationErrorCopy,
  useDecideCouncilChapter,
  useInviteChapter,
  type CouncilChapterAsk,
  type CouncilMemberStep,
  type CouncilChapterRow,
  type InviteCandidate,
} from "./use-council-chapters";
import type { Tell } from "./use-failure-line";

/** A step on the council's Chapters waiting on the officer's answer. */
export type CouncilChapterAsking = {
  row: CouncilChapterRow;
  step: CouncilChapterAsk;
};

/**
 * One affiliation step at a time per row: `isBusy(key)` says whether that
 * row's step is still running, a second press on it does nothing until it
 * settles, and a step settling clears only its own row, never another's
 * still on its way. A failed step is said through `say` in the API's own
 * sentence where it has one (`affiliationErrorCopy`), else `fallback`. The
 * council's Chapters and a chapter's School and council both run their
 * steps through this.
 */
export function useAffiliationStepRunner(say: Tell) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  // The keys running now, read synchronously so a double press is refused
  // before React has drawn the first one's busy look.
  const running = useRef(new Set<string>());
  async function run(
    key: string,
    step: () => Promise<unknown>,
    fallback: string,
  ) {
    if (running.current.has(key)) return;
    running.current.add(key);
    setBusy(new Set(running.current));
    try {
      await step();
    } catch (error) {
      say(affiliationErrorCopy(error, fallback), "failed");
    } finally {
      running.current.delete(key);
      setBusy(new Set(running.current));
    }
  }
  return { isBusy: (key: string) => busy.has(key), run };
}

/**
 * What a council's Chapters page does, on web and the phone alike (#8307):
 * accept a request or reinstate a member in one press, ask first before
 * suspending, removing, declining or cancelling an invite, and invite a
 * chapter. One step runs at a time per chapter (`isBusy`, by its link's id
 * or, for an invite, the chapter's), and a failed one is said through `report`
 * in the API's own sentence where it has one (`affiliationErrorCopy`).
 */
export function useCouncilChapterSteps({
  report,
}: {
  /** Says a failed step's line: each app's toast. */
  report: (line: string) => void;
}) {
  const decide = useDecideCouncilChapter();
  const invite = useInviteChapter();
  const { isBusy, run } = useAffiliationStepRunner(report);
  const [asking, setAsking] = useState<CouncilChapterAsking | null>(null);

  const answer = (
    row: CouncilChapterRow,
    status: (typeof COUNCIL_CHAPTER_ASKS)[CouncilChapterAsk]["to"] | "accepted",
  ) =>
    void run(
      row.link.id,
      () => decide.mutateAsync({ linkId: row.link.id, status }),
      COUNCIL_CHAPTERS_COPY.actionFailed,
    );

  return {
    /** Whether this row's step is on its way. */
    busy: (row: CouncilChapterRow) => isBusy(row.link.id),
    /** A member's step from its menu (`councilMemberSteps`). */
    member: (row: CouncilChapterRow, step: CouncilMemberStep) =>
      step === "reinstate" ? answer(row, "accepted") : setAsking({ row, step }),
    /** The step waiting on the officer's answer, with its words. */
    asking: asking
      ? { ...asking, words: COUNCIL_CHAPTER_ASKS[asking.step] }
      : null,
    /** Accepts a request, or reinstates a suspended member. */
    accept: (row: CouncilChapterRow) => answer(row, "accepted"),
    /** Asks before a step that takes something away. */
    ask: (row: CouncilChapterRow, step: CouncilChapterAsk) =>
      setAsking({ row, step }),
    /** Closes the question without doing it. */
    dismiss: () => setAsking(null),
    /** Does the step the question asked about. */
    confirm: () => {
      if (!asking) return;
      setAsking(null);
      answer(asking.row, COUNCIL_CHAPTER_ASKS[asking.step].to);
    },
    /** Invites a chapter from Invite a chapter's list. */
    invite: (candidate: InviteCandidate) =>
      void run(
        candidate.chapter.id,
        () => invite.mutateAsync(candidate.chapter.id),
        COUNCIL_CHAPTERS_COPY.inviteFailed,
      ),
    inviting: invite.isPending,
  };
}
