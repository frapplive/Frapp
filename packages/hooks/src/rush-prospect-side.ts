import type { RushWriteFailed } from "./rush-work";
import { useRef, useState } from "react";
import { formatPhone } from "@repo/formatting";
import {
  RUSH_FOLLOW_UP_AHEAD_DAYS,
  RUSH_RATING_MAX,
  RUSH_RATING_MIN,
  shiftRushDayKey,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { matchesWordStarts } from "./fuzzy-match";
import {
  rushAppliedTags,
  rushRatingSummary,
  rushStanding,
  rushStandingLabel,
  type RushPipelineAccess,
} from "./rush-pipeline";
import {
  rushGiveFailedLine,
  rushGiveToChoices,
  type RushGiveToChoice,
} from "./rush-list";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushStageChoices,
} from "./rush-prospect";
import { rushDayInSentence } from "./rush-dates";
import { rushFollowUpFor, rushRowMark } from "./rush-work";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import { useVoteRushCandidate } from "./use-rush";
import {
  useConfirmFormReferrer,
  useDismissFormReferrer,
} from "./use-interest-form";
import {
  useClearRushFollowUp,
  useCreateRushTag,
  useRateRushCandidate,
  useSetRushCandidateTags,
  useSetRushFollowUp,
  useSetRushOwner,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "./use-rush-pipeline";

/**
 * A prospect's details (R14Prospect, #6457 steps 3G4 and 3G8): what web's
 * side column (`apps/web/frapp/recruitment/prospect-side.tsx`) and the
 * phone's details sheet (`apps/mobile/frapp/recruitment/
 * prospect-details-sheet.tsx`) both work out, so the two can't drift: which
 * rows and controls show, and the writes each row makes. Each app keeps only
 * its rendering and says a refused write its own way (`failed`).
 */

/** A member the owner picker offers (`rushMemberOptions`). */
export type RushProspectMember = { user_id: string; display_name: string };

export type RushProspectSideProps = {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  staleDays: number;
  /** `YYYY-MM-DD` on this device. */
  today: string;
  /** `users.id`, or `null` until it is known. */
  viewerId: string | null;
  /** The chapter's members, the viewer first (`rushMemberOptions`). */
  members: readonly RushProspectMember[];
  /** No paid-write hold: writes may be made now. */
  writable: boolean;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
};

/** Every rating a star sets, lowest first. */
export const RUSH_RATING_STEPS: readonly number[] = Array.from(
  { length: RUSH_RATING_MAX - RUSH_RATING_MIN + 1 },
  (_, index) => RUSH_RATING_MIN + index,
);

/**
 * Which rows and controls the details show: a control only to a role that
 * may use it (`rushPipelineAccess`), and only while a paid write is open
 * (`writable`), else the row reads its value.
 */
export function rushProspectSideView({
  candidate,
  stages,
  access,
  staleDays,
  today,
  viewerId,
  writable,
}: Pick<
  RushProspectSideProps,
  | "candidate"
  | "stages"
  | "access"
  | "staleDays"
  | "today"
  | "viewerId"
  | "writable"
>) {
  const current = stages.find((stage) => stage.key === candidate.stage);
  // Nobody works themself as a prospect (`rush.md` § Contacts, owner and
  // follow-ups).
  const self = viewerId !== null && candidate.user_id === viewerId;
  // A mark places them, not their stage, so a stage picked here would change
  // nothing they could see: the row reads "Bid given" or "Joined".
  const standing = rushStanding(candidate, stages);
  const marked = standing === "given" || standing === "joined";
  const results = access.viewResults ? rushRatingSummary(candidate) : null;
  const showVotes =
    access.vote || (access.viewResults && candidate.vote_count !== undefined);
  return {
    closed: current?.category === "closed",
    canMove: access.move && writable && !marked,
    /** The Stage row's words when it isn't a picker. */
    stage: rushStandingLabel(stages, candidate),
    stageOptions: rushStageChoices(candidate, stages).map((stage) => ({
      value: stage.key,
      label: stage.label,
    })),
    canEditFollowUp: access.add && writable && !self,
    /** Say whether the member the sign-up form matched referred them. */
    canAnswerReferrer: access.add && writable && !self,
    stale: rushRowMark(candidate, staleDays, today)?.tone === "stale",
    results,
    showVotes,
    thinks: access.vote || results !== null || showVotes,
    canTag: access.writeNotes && writable,
    canCreateTag: access.manage && writable,
  };
}

/**
 * `rushProspectSideView`, with what each row is drawn from: the owner row's
 * props, the follow-up row's (`null` for a closed prospect, which has none),
 * and the tags'.
 */
export function rushProspectSideRows(props: RushProspectSideProps) {
  const view = rushProspectSideView(props);
  const { candidate, access, viewerId, members, writable, today } = props;
  const owner: RushProspectOwnerProps = {
    candidate,
    access,
    viewerId,
    members,
    writable,
  };
  const followUp: RushProspectFollowUpProps | null = view.closed
    ? null
    : {
        candidate,
        canEdit: view.canEditFollowUp,
        stale: view.stale,
        today,
        viewerId,
      };
  return {
    ...view,
    owner,
    followUp,
    tags: {
      candidate,
      tags: props.tags,
      canTag: view.canTag,
      canCreate: view.canCreateTag,
    },
  };
}

/** Moves the prospect to the stage picked by its key, when there is one. */
export function rushProspectPickStage(
  candidate: RushPipelineCandidate,
  stages: readonly RushStage[],
  key: string,
  onMove: RushProspectSideProps["onMove"],
): void {
  const stage = stages.find((s) => s.key === key);
  if (stage) onMove(candidate, [stage]);
}

/** What the owner row works from. */
export type RushProspectOwnerProps = Pick<
  RushProspectSideProps,
  "candidate" | "access" | "viewerId" | "members" | "writable"
>;

/**
 * The owner, by the owner rule `rushGiveToChoices` holds for the List's Give
 * to too, so the two can't drift: `rush:manage` picks any member (the
 * current owner leads the list) or nobody; `rush:add` claims an unowned
 * prospect or lets go of their own. A refusal is said in
 * `rushOwnerProblem`'s words.
 */
export function useRushProspectOwner({
  candidate,
  access,
  viewerId,
  members,
  writable,
}: RushProspectOwnerProps) {
  const setOwner = useSetRushOwner();
  const faces = useMemberDisplayNames();
  const [failure, setFailure] = useState<
    (ActionFailure & { choice: RushGiveToChoice }) | null
  >(null);
  const choices = writable
    ? rushGiveToChoices(candidate, members, access, viewerId, {
        withCurrent: true,
      })
    : [];

  const save = (choice: RushGiveToChoice) => {
    setFailure(null);
    setOwner.mutate(
      {
        candidateId: candidate.id,
        ownerId: choice.ownerId,
        ownerName: choice.ownerName,
        onlyIfUnowned: candidate.owner_id === null,
      },
      {
        onError: (error) =>
          setFailure({
            ...actionFailure(
              error,
              rushGiveFailedLine(candidate.display_name, error),
            ),
            choice,
          }),
      },
    );
  };

  return {
    faces,
    /** The last change that failed, for the error toast. */
    failure,
    /** Gives them to the same member again. */
    retry: () => {
      if (failure) save(failure.choice);
    },
    pending: setOwner.isPending,
    mine: viewerId !== null && candidate.owner_id === viewerId,
    /** `rush:manage` with someone to offer: the owner is a picker. */
    picker: access.manage && choices.length > 0,
    choices,
    // `rush:add` alone: one choice at most, the viewer (Claim) or nobody
    // (Let go).
    only: access.manage ? undefined : choices[0],
    save,
    /**
     * The picker's options, each member led by what `lead` draws for them
     * (a face); the empty value is nobody, with no lead.
     */
    options: <L>(lead: (id: string, name: string) => L) =>
      choices.map((choice) => ({
        value: choice.ownerId ?? "",
        label: choice.label,
        lead: choice.ownerId
          ? lead(choice.ownerId, choice.ownerName ?? "")
          : undefined,
      })),
    /** The owner as the row reads them: "You" for the viewer. */
    ownerWord:
      viewerId !== null && candidate.owner_id === viewerId
        ? WORDS.you
        : candidate.owner_name,
    /** `only`'s button: Claim, or Let go of their own. */
    onlyWord: choices[0]?.ownerId ? WORDS.claim : WORDS.letGo,
    /** The picker's empty value is nobody. */
    pick: (id: string) => {
      const choice = choices.find((c) => (c.ownerId ?? "") === id);
      if (choice) save(choice);
    },
  };
}

/** A follow-up as it reads: "Tomorrow, call him". */
export function rushFollowUpDayLine(
  on: string,
  today: string,
  note: string | null | undefined,
): string {
  const day = rushDayInSentence(on, today);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}${note ? `, ${note}` : ""}`;
}

/** What the follow-up row works from. */
export type RushProspectFollowUpProps = {
  candidate: RushPipelineCandidate;
  /** `rush:add`, a paid write open, and not the viewer themself. */
  canEdit: boolean;
  /** Stale with no follow-up set: the row says it needs one. */
  stale: boolean;
  today: string;
  viewerId: string | null;
};

/**
 * The follow-up: its day and what to do. `rush:add` picks the day (today up
 * to 180 days ahead), types what to do and clears it. Who it's for is the
 * API's default: the one already set, else the owner, else whoever sets it.
 */
export function useRushProspectFollowUp({
  candidate,
  today,
  viewerId,
  failed,
}: Pick<RushProspectFollowUpProps, "candidate" | "today" | "viewerId"> & {
  failed: RushWriteFailed;
}) {
  const setFollowUp = useSetRushFollowUp();
  const clear = useClearRushFollowUp();
  const [failure, setFailure] = useState<
    (ActionFailure & { dueOn: string; note: string | null }) | null
  >(null);
  const on = candidate.follow_up_on;

  const save = (dueOn: string, note: string | null) => {
    setFailure(null);
    setFollowUp.mutate(
      {
        candidateId: candidate.id,
        dueOn,
        ...(note ? { note } : {}),
        ...(candidate.follow_up_user_id
          ? { forUserId: candidate.follow_up_user_id }
          : {}),
      },
      {
        onError: (error) =>
          setFailure({
            ...actionFailure(error, failureLine(error, WORDS.failed.followUp)),
            dueOn,
            note,
          }),
      },
    );
  };

  return {
    on,
    forWhom: rushFollowUpFor(candidate, viewerId),
    line: on ? rushFollowUpDayLine(on, today, candidate.follow_up_note) : null,
    /** The last save that failed, for the error toast. */
    failure,
    /** Saves the same day and words again. */
    retry: () => {
      if (failure) save(failure.dueOn, failure.note);
    },
    max: shiftRushDayKey(today, RUSH_FOLLOW_UP_AHEAD_DAYS),
    /** The day picked, what to do kept. */
    saveDay: (day: string) => save(day, candidate.follow_up_note),
    /** What to do typed, on the day already set. */
    saveNote: (note: string) => {
      if (on) save(on, note || null);
    },
    /** The note field's key: a new note from the server starts it over. */
    noteKey: `${candidate.id}:${candidate.follow_up_note ?? ""}`,
    clearing: clear.isPending,
    clear: () => {
      if (clear.isPending) return;
      clear.mutate(candidate.id, {
        onError: failed(WORDS.failed.clearFollowUp),
      });
    },
  };
}

/** What to do, typed: saved trimmed when it changed (`commit`). */
export function useRushFollowUpNote(
  saved: string,
  onSave: (note: string) => void,
) {
  const [typed, setTypedState] = useState(saved);
  // What this edit already sent, so the phone's Done and the blur it causes
  // send it once; typing again clears it.
  const sent = useRef<string | null>(null);
  const setTyped = (next: string) => {
    sent.current = null;
    setTypedState(next);
  };
  return {
    typed,
    setTyped,
    commit: () => {
      const next = typed.trim();
      if (next === saved || next === sent.current) return;
      sent.current = next;
      onSave(next);
    },
    reset: () => setTyped(saved),
  };
}

/**
 * The viewer's own 1-to-5 stars (`rush:vote`): a press saves at once.
 * Nobody's rating is shown by name.
 */
export function useRushProspectRating(
  candidate: RushPipelineCandidate,
  failed: RushWriteFailed,
) {
  const rate = useRateRushCandidate();
  return {
    value: candidate.viewer_rating ?? null,
    rate: (step: number) =>
      rate.mutate(
        { candidateId: candidate.id, rating: step },
        { onError: failed(WORDS.failed.rating) },
      ),
  };
}

/**
 * The vote (`rush:vote`): Vote until you have, then Voted, with no unvote,
 * as the API has none. How many have voted shows only to a role that sees
 * results; the room never sees who.
 */
export function useRushProspectVote(
  candidate: RushPipelineCandidate,
  access: RushPipelineAccess,
  failed: RushWriteFailed,
) {
  const vote = useVoteRushCandidate();
  return {
    count: access.viewResults ? candidate.vote_count : undefined,
    pending: vote.isPending,
    vote: () =>
      vote.mutate(candidate.id, { onError: failed(WORDS.failed.vote) }),
  };
}

/**
 * The prospect's tags (`rush:notes` to change them), in the chapter's
 * order, and the chapter's others it can be given.
 */
export function useRushProspectTags(
  candidate: RushPipelineCandidate,
  tags: readonly RushTag[],
  failed: RushWriteFailed,
  {
    canTag = false,
    canCreate = false,
  }: { canTag?: boolean; canCreate?: boolean } = {},
) {
  const setTags = useSetRushCandidateTags();
  const change = (input: { add?: string; remove?: string }) =>
    setTags.change(
      { candidateId: candidate.id, ...input },
      { onError: failed(WORDS.failed.tags) },
    );
  const applied = rushAppliedTags(candidate.tag_ids, tags);
  const addable = tags.filter((tag) => !candidate.tag_ids.includes(tag.id));
  return {
    applied,
    addable,
    /** No tags and no way to add one: the section doesn't show. */
    hidden: applied.length === 0 && !canTag,
    /** Add, when there's a tag to give or one may be created. */
    canAdd: canTag && (addable.length > 0 || canCreate),
    /** The chapter has no tags, and this role can't create one. */
    noTags: canTag && tags.length === 0 && !canCreate,
    add: (id: string) => change({ add: id }),
    remove: (id: string) => change({ remove: id }),
  };
}

/**
 * The tag search: the addable tags matching what's typed, and, for a role
 * that may create one, the typed tag when no tag has its name. Picking or
 * creating a tag adds it, empties the search and calls `onDone`.
 */
export function useRushTagSearch({
  addable,
  all,
  canCreate,
  onAdd,
  onDone,
  failed,
}: {
  addable: readonly RushTag[];
  all: readonly RushTag[];
  canCreate: boolean;
  onAdd: (id: string) => void;
  onDone: () => void;
  failed: RushWriteFailed;
}) {
  const create = useCreateRushTag();
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const exists = all.some(
    (tag) => tag.label.toLowerCase() === typed.toLowerCase(),
  );
  const done = () => {
    setQuery("");
    onDone();
  };
  return {
    query,
    setQuery,
    typed,
    shown: typed
      ? addable.filter((tag) => matchesWordStarts(tag.label, typed))
      : addable,
    /** Offer to create the typed tag. */
    offerCreate: canCreate && typed !== "" && !exists,
    creating: create.isPending,
    reset: () => setQuery(""),
    pick: (id: string) => {
      onAdd(id);
      done();
    },
    create: () => {
      if (create.isPending) return;
      create.mutate(typed, {
        onSuccess: (tag) => onAdd(tag.id),
        onError: failed(WORDS.failed.createTag),
        onSettled: done,
      });
    },
  };
}

/** Who referred a prospect on the sign-up form, the member it names first. */
export function rushFormReferrer(submission: {
  referrer_suggestion?: { display_name: string } | null;
  referrer_text?: string | null;
}): string | null {
  return (
    submission.referrer_suggestion?.display_name ??
    submission.referrer_text ??
    null
  );
}

/** What the sign-up form's rows read of a submission (`useCandidateForm`). */
export type RushSignUpSubmission = {
  class_year?: number | null;
  answers: readonly { question: string; answer: string }[];
  referrer_suggestion?: { user_id: string; display_name: string } | null;
  referrer_text?: string | null;
  referrer_confirmed?: boolean;
  phone?: string | null;
  email: string;
};

/** The member the form matched to "Who referred you?". */
export type RushSignUpReferrer = {
  member: { id: string; name: string };
  /** What they typed, when it reads differently from the member's name. */
  typed: string | null;
  /** A member confirmed the match. */
  confirmed: boolean;
};

/** One row of what a prospect gave on the sign-up form. */
export type RushSignUpRow = {
  key: string;
  label: string;
  value: string;
  /** The `tel:` or `mailto:` address that reaches them, for a phone or email. */
  href?: string;
  /** The referrer's row, when the form matched a member. */
  referrer?: RushSignUpReferrer;
};

/**
 * What a prospect gave on the sign-up form, in the board's order: class,
 * their answers, who referred them, then how to reach them (phone, when
 * given, and email).
 */
export function rushSignUpRows(
  submission: RushSignUpSubmission,
): RushSignUpRow[] {
  const referrer = rushFormReferrer(submission);
  const suggested = submission.referrer_suggestion;
  const typed = submission.referrer_text?.trim();
  return [
    ...(submission.class_year
      ? [
          {
            key: "class",
            label: WORDS.classYear,
            value: String(submission.class_year),
          },
        ]
      : []),
    ...submission.answers.map((line, index) => ({
      key: `answer-${index}`,
      label: line.question,
      value: line.answer,
    })),
    ...(referrer
      ? [
          {
            key: "referrer",
            label: WORDS.referredBy,
            value: referrer,
            ...(suggested
              ? {
                  referrer: {
                    member: {
                      id: suggested.user_id,
                      name: suggested.display_name,
                    },
                    typed:
                      typed &&
                      typed.toLowerCase() !==
                        suggested.display_name.toLowerCase()
                        ? typed
                        : null,
                    confirmed: submission.referrer_confirmed === true,
                  },
                }
              : {}),
          },
        ]
      : []),
    ...(submission.phone
      ? [
          {
            key: "phone",
            label: WORDS.phone,
            value: formatPhone(submission.phone),
            href: `tel:${submission.phone}`,
          },
        ]
      : []),
    {
      key: "email",
      label: WORDS.email,
      value: submission.email,
      href: `mailto:${submission.email}`,
    },
  ];
}

/**
 * The two answers to a referrer the form matched, for a role that adds
 * prospects (`rushProspectSideView`'s `canAnswerReferrer`): yes, or not that
 * member, which leaves what the prospect typed. Either stays pending until
 * the form is read again, so a second press can't undo the first.
 */
export function useRushSignUpReferrer(
  candidateId: string,
  failed: RushWriteFailed,
) {
  const confirm = useConfirmFormReferrer({
    onRefused: failed(WORDS.failed.confirmReferrer),
  });
  const drop = useDismissFormReferrer({
    onRefused: failed(WORDS.failed.notReferrer),
  });
  const pending = confirm.isPending || drop.isPending;
  return {
    pending,
    confirm: () => {
      if (pending) return;
      confirm.mutate(candidateId);
    },
    drop: () => {
      if (pending) return;
      drop.mutate(candidateId);
    },
  };
}
