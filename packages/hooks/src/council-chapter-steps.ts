"use client";

import { useState } from "react";
import { COUNCIL_CHAPTERS_COPY } from "@repo/validation";
import { useAffiliationStepRunner } from "./council-joining";
import {
  COUNCIL_CHAPTER_ASKS,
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
 * What a council's Chapters page does, on web and the phone alike (#8307):
 * accept a request or reinstate a member in one press, ask first before
 * suspending, removing, declining or cancelling an invite, and invite a
 * chapter. One step runs at a time per chapter (`isBusy`, by its link's id
 * or, for an invite, the chapter's), and a failed one is said through `tell`
 * in the API's own sentence where it has one (`affiliationErrorCopy`).
 */
export function useCouncilChapterSteps({
  held,
  tell,
}: {
  /** Pending approval: its invites wait to go out (`councilPending`). */
  held: boolean;
  tell: Tell;
}) {
  const decide = useDecideCouncilChapter();
  const invite = useInviteChapter();
  const { isBusy, run } = useAffiliationStepRunner(tell);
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
        async () => {
          await invite.mutateAsync(candidate.chapter.id);
          tell(
            held
              ? COUNCIL_CHAPTERS_COPY.inviteHeld
              : COUNCIL_CHAPTERS_COPY.inviteSent,
          );
        },
        COUNCIL_CHAPTERS_COPY.inviteFailed,
      ),
    inviting: invite.isPending,
  };
}
