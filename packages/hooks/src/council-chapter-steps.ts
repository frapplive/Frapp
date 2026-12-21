"use client";

import { useState } from "react";
import { COUNCIL_CHAPTERS_COPY } from "@repo/validation";
import {
  COUNCIL_CHAPTER_ASKS,
  affiliationErrorCopy,
  useDecideCouncilChapter,
  useInviteChapter,
  type CouncilChapterAsk,
  type CouncilChapterRow,
  type InviteCandidate,
} from "./use-council-chapters";

/** A step on the council's Chapters waiting on the officer's answer. */
export type CouncilChapterAsking = {
  row: CouncilChapterRow;
  step: CouncilChapterAsk;
};

/**
 * One affiliation step at a time per row: `busyId` names the row whose step
 * is running, and a failed step is said through `say` in the API's own
 * sentence where it has one (`affiliationErrorCopy`), else `fallback`. The
 * council's Chapters and a chapter's School and council both run their
 * steps through this.
 */
export function useAffiliationStepRunner(say: (line: string) => void) {
  const [busyId, setBusyId] = useState<string | null>(null);
  async function run(
    key: string,
    step: () => Promise<unknown>,
    fallback: string,
  ) {
    setBusyId(key);
    try {
      await step();
    } catch (error) {
      say(affiliationErrorCopy(error, fallback));
    } finally {
      setBusyId(null);
    }
  }
  return { busyId, run };
}

/**
 * What a council's Chapters page does, on web and the phone alike (#8307):
 * accept a request or reinstate a member in one press, ask first before
 * suspending, removing, declining or cancelling an invite, and invite a
 * chapter. One step runs at a time per chapter (`busyId`, its link's id or,
 * for an invite, the chapter's), and a failed one is said through `report`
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
  const { busyId, run } = useAffiliationStepRunner(report);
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
    /** The link (or invited chapter) whose step is running. */
    busyId,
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
