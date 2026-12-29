"use client";

import { useState } from "react";
import type { SymbolName } from "@repo/theme/symbols";
import { COUNCIL_CHAPTERS_COPY } from "@repo/validation";
import {
  useCancelChapterInvite,
  useChapterEmailForm,
  type CouncilChapterInvite,
  type InviteOption,
} from "./council-chapter-invites";
import { useAffiliationStepRunner } from "./council-joining";
import {
  COUNCIL_CHAPTER_ASKS,
  COUNCIL_MEMBER_STEP_WORDS,
  councilMemberSteps,
  useDecideCouncilChapter,
  useInviteChapter,
  type CouncilChapterAsk,
  type CouncilMemberStep,
  type CouncilChapterRow,
} from "./use-council-chapters";
import type { Tell } from "./use-failure-line";

/** A row of a member's menu, as each app's `MenuEntry`. */
type StepEntry =
  | "separator"
  | {
      label: string;
      icon: SymbolName;
      danger?: true;
      disabled?: true;
      onSelect: () => void;
    };

/** A step on the council's Chapters waiting on the officer's answer. */
type Asking =
  | { kind: "link"; row: CouncilChapterRow; step: CouncilChapterAsk }
  | { kind: "email"; invite: CouncilChapterInvite };

/**
 * What a council's Chapters page does, on web and the phone alike (#8307):
 * accept a request or reinstate a member in one press, ask first before
 * suspending, removing, declining or cancelling an invite, and invite a
 * chapter, by an officer's email when it isn't on Frapp yet (#9071). One step
 * runs at a time per chapter (`busy`, by its link's id, its invite's or, for
 * an invite, the chapter's), and a failed one is said through `tell` in the
 * API's own sentence where it has one (`affiliationErrorCopy`).
 */
export function useCouncilChapterSteps({
  held,
  tell,
  onEnded,
}: {
  /** Pending approval: its invites wait to go out (`councilPending`). */
  held: boolean;
  tell: Tell;
  /** A step took this chapter off the list: its page has nothing left. */
  onEnded?: (chapterId: string) => void;
}) {
  const decide = useDecideCouncilChapter();
  const invite = useInviteChapter();
  const cancel = useCancelChapterInvite();
  const email = useChapterEmailForm({ held, tell });
  const { isBusy, run } = useAffiliationStepRunner(tell);
  const [asking, setAsking] = useState<Asking | null>(null);

  const answer = (
    row: CouncilChapterRow,
    status: (typeof COUNCIL_CHAPTER_ASKS)[CouncilChapterAsk]["to"] | "accepted",
  ) =>
    void run(
      row.link.id,
      async () => {
        await decide.mutateAsync({ linkId: row.link.id, status });
        if (status === "declined" || status === "ended")
          onEnded?.(row.chapter.id);
      },
      COUNCIL_CHAPTERS_COPY.actionFailed,
    );

  const inviteChapter = (chapterId: string) =>
    void run(
      chapterId,
      async () => {
        await invite.mutateAsync(chapterId);
        tell(
          held
            ? COUNCIL_CHAPTERS_COPY.inviteHeld
            : COUNCIL_CHAPTERS_COPY.inviteSent,
        );
      },
      COUNCIL_CHAPTERS_COPY.inviteFailed,
    );

  const busy = (row: CouncilChapterRow) => isBusy(row.link.id);
  const member = (row: CouncilChapterRow, step: CouncilMemberStep) =>
    step === "reinstate"
      ? answer(row, "accepted")
      : setAsking({ kind: "link", row, step });

  return {
    /** Whether this row's step is on its way. */
    busy,
    /**
     * A member's menu, on its row and on its own page, by `councilMemberSteps`.
     * While its step runs the entries stay, held, so the "..." keeps its place
     * and the focus.
     */
    menu: (row: CouncilChapterRow, canManage: boolean): StepEntry[] =>
      councilMemberSteps(row, canManage).flatMap((step) => {
        const { danger } = COUNCIL_MEMBER_STEP_WORDS[step];
        const entry = {
          label: COUNCIL_MEMBER_STEP_WORDS[step].label,
          icon: COUNCIL_MEMBER_STEP_WORDS[step].icon,
          danger: danger || undefined,
          disabled: busy(row) || undefined,
          onSelect: () => member(row, step),
        };
        return danger ? (["separator", entry] as const) : [entry];
      }),
    /** The step waiting on the officer's answer: whose, and its words. */
    asking: asking
      ? asking.kind === "link"
        ? {
            name: asking.row.chapter.name,
            words: COUNCIL_CHAPTER_ASKS[asking.step],
          }
        : {
            name: asking.invite.chapter.name,
            words: COUNCIL_CHAPTER_ASKS.cancel,
          }
      : null,
    /** Accepts a request, or reinstates a suspended member. */
    accept: (row: CouncilChapterRow) => answer(row, "accepted"),
    /** Asks before a step that takes something away. */
    ask: (row: CouncilChapterRow, step: CouncilChapterAsk) =>
      setAsking({ kind: "link", row, step }),
    /** Closes the question without doing it. */
    dismiss: () => setAsking(null),
    /** Does the step the question asked about. */
    confirm: () => {
      if (!asking) return;
      setAsking(null);
      if (asking.kind === "link") {
        answer(asking.row, COUNCIL_CHAPTER_ASKS[asking.step].to);
        return;
      }
      const { id } = asking.invite;
      void run(
        id,
        () => cancel.mutateAsync(id),
        COUNCIL_CHAPTERS_COPY.actionFailed,
      );
    },
    /** Invites a chapter from Invite a chapter's list. */
    invite: (option: InviteOption) =>
      option.onFrapp
        ? inviteChapter(option.candidate.chapter.id)
        : email.open(option.listed),
    inviting: invite.isPending,
    /** The officer's email, asked for when the chapter isn't on Frapp yet. */
    email,
    /** An invite sent by email, in the Invited section. */
    emailInvite: {
      busy: (row: CouncilChapterInvite) =>
        isBusy(row.id) || (row.chapter_id !== null && isBusy(row.chapter_id)),
      changeEmail: (row: CouncilChapterInvite) =>
        email.open(row.chapter, row.email),
      cancel: (row: CouncilChapterInvite) =>
        setAsking({ kind: "email", invite: row }),
      /** Somebody else set the chapter up: its ordinary invite. */
      inviteNow: (row: CouncilChapterInvite) => {
        if (row.chapter_id !== null) inviteChapter(row.chapter_id);
      },
    },
  };
}
