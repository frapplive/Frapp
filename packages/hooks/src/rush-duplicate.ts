import { useState } from "react";
import {
  formatPhone,
  formatWeekdayDay,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { RUSH_RATING_MAX, formatRushDay } from "@repo/validation";
import { rushInstantInSentence } from "./rush-dates";
import {
  RUSH_BID_STATE_WORDS,
  rushAddedByLine,
  rushNotesMode,
  rushStageLabel,
  type RushPipelineAccess,
} from "./rush-pipeline";
import { RUSH_PROSPECT_WORDS as WORDS } from "./rush-prospect";
import {
  rushFormReferrer,
  type RushSignUpSubmission,
} from "./rush-prospect-side";
import {
  useCarryRushDrafts,
  type RushProspectBodyProps,
} from "./rush-prospect-pane";
import { RUSH_FIELD_WORDS, type RushWriteFailed } from "./rush-work";
import {
  useCandidateForm,
  useDismissFormNamesake,
  useLinkFormNamesake,
} from "./use-interest-form";
import {
  useRushNotes,
  useRushPipeline,
  type RushNote,
  type RushPipelineCandidate,
  type RushStage,
} from "./use-rush-pipeline";

/**
 * Two prospects who may be one person (#5985): someone a member added by
 * hand, and a sign-up of the same name. The card on either one's page and
 * Compare, the two side by side with Merge and Different people,
 * for web's pane (`apps/web/frapp/recruitment/duplicate.tsx`) and the phone's
 * screen (`apps/mobile/frapp/recruitment/duplicate.tsx`).
 */

/** The two, by how each arrived: Compare draws the sign-up first. */
export type RushDuplicatePair = {
  form: RushPipelineCandidate;
  added: RushPipelineCandidate;
};

/** The pair a prospect is in, or `null` when nobody else may be them. */
export function rushDuplicatePair(
  candidate: RushPipelineCandidate,
  candidates: readonly RushPipelineCandidate[],
): RushDuplicatePair | null {
  if (candidate.possible_duplicate_id == null) return null;
  const other = candidates.find(
    (each) => each.id === candidate.possible_duplicate_id,
  );
  if (!other || (candidate.origin === "pnm") === (other.origin === "pnm")) {
    return null;
  }
  return candidate.origin === "pnm"
    ? { form: candidate, added: other }
    : { form: other, added: candidate };
}

/** One prospect's side of a row. */
export type RushCompareCell = {
  /** `null` when this one has none. */
  text: string | null;
  /** The member it names, for their face. */
  member?: { id: string; name: string };
  /** False when the merged prospect takes the other one's value instead. */
  kept: boolean;
  /** Notes only: how many more there are than the one shown. */
  more?: number;
};

export type RushCompareRow = {
  key: string;
  label: string;
  form: RushCompareCell;
  added: RushCompareCell;
};

const NONE: RushCompareCell = { text: null, kept: true };

/**
 * What each prospect holds, and which of it the merged one keeps, by
 * `link_interest_form_namesake`'s rules: the hand-added prospect's stage,
 * owner and follow-up, with the sign-up's where it has none (a stage still
 * New counts as none), and the later of the two last contacts. Neither an
 * owner nor a follow-up is kept for the member the prospect is. A bid on the
 * sign-up goes with it, and a member who rated both keeps the hand-added
 * one's rating; only the viewer's own is known here. The form's answers and
 * both sides' notes and tags all stay; what the prospect wrote on the
 * form is read with the notes about them. A row neither has is left out.
 */
export function rushCompareRows({
  pair: { form, added },
  stages,
  submission,
  notes,
  today,
}: {
  pair: RushDuplicatePair;
  stages: readonly RushStage[];
  submission: RushSignUpSubmission | null;
  /** Each side's notes, empty for a viewer who may not read them. */
  notes: { form: readonly RushNote[]; added: readonly RushNote[] };
  /** `YYYY-MM-DD` on this device. */
  today: string;
}): RushCompareRow[] {
  const addedIsNew =
    stages.find((stage) => stage.key === added.stage)?.category === "new";
  const pick = (
    side: (candidate: RushPipelineCandidate) => Omit<RushCompareCell, "kept">,
    /** Whose value the merged one takes, or `null` for neither's. */
    from: RushPipelineCandidate | null,
  ) => {
    const cells = { form: side(form), added: side(added) };
    const merged = from && side(from).text;
    const kept = (cell: Omit<RushCompareCell, "kept">) =>
      cell.text === null || cell.text === merged;
    return {
      form: { ...cells.form, kept: kept(cells.form) },
      added: { ...cells.added, kept: kept(cells.added) },
    };
  };
  /** The hand-added one where it has a value to keep, else the sign-up. */
  const first = (has: (candidate: RushPipelineCandidate) => boolean) =>
    [added, form].find(has) ?? null;
  const self = added.user_id ?? form.user_id;
  const referrer = submission ? rushFormReferrer(submission) : null;
  const suggested = submission?.referrer_suggestion;
  const answer = (text: string | null | undefined): RushCompareCell =>
    text ? { text, kept: true } : NONE;

  const rows: RushCompareRow[] = [
    {
      key: "stage",
      label: WORDS.stage,
      ...pick((c) => ({ text: rushStageLabel(stages, c) }), addedIsNew ? form : added),
    },
    {
      key: "bid",
      label: WORDS.bid,
      ...pick(
        (c) => ({
          text:
            c.bid_state === "none" ? null : RUSH_BID_STATE_WORDS[c.bid_state],
        }),
        added,
      ),
    },
    {
      key: "owner",
      label: WORDS.owner,
      ...pick(
        (c) =>
          c.owner_id
            ? {
                text: c.owner_name ?? RUSH_FIELD_WORDS.formerMember,
                member: { id: c.owner_id, name: c.owner_name ?? "" },
              }
            : { text: null },
        first((c) => c.owner_id !== null && c.owner_id !== self),
      ),
    },
    {
      key: "follow-up",
      label: WORDS.followUp,
      ...pick(
        (c) => ({
          text: c.follow_up_on
            ? [formatRushDay(c.follow_up_on, today), c.follow_up_note]
                .filter(Boolean)
                .join(" · ")
            : null,
        }),
        first(
          (c) =>
            c.follow_up_on !== null &&
            (self === null || c.follow_up_user_id !== self),
        ),
      ),
    },
    {
      key: "last-contact",
      label: WORDS.contacted,
      ...pick(
        (c) => ({
          text: c.last_contact_on
            ? formatWeekdayDay(parseBareDateLocalNoon(c.last_contact_on))
            : null,
        }),
        (form.last_contact_on ?? "") > (added.last_contact_on ?? "")
          ? form
          : added,
      ),
    },
    {
      key: "rating",
      label: WORDS.yourRating,
      ...pick(
        (c) => ({
          text:
            c.viewer_rating == null
              ? null
              : WORDS.rateStep(c.viewer_rating, RUSH_RATING_MAX),
        }),
        first((c) => c.viewer_rating != null),
      ),
    },
    {
      key: "class",
      label: WORDS.classYear,
      form: answer(submission?.class_year ? `${submission.class_year}` : null),
      added: NONE,
    },
    {
      key: "phone",
      label: WORDS.phone,
      form: answer(formatPhone(submission?.phone)),
      added: NONE,
    },
    {
      key: "email",
      label: WORDS.email,
      form: answer(submission?.email),
      added: NONE,
    },
    {
      key: "referrer",
      label: WORDS.referredBy,
      form: {
        ...answer(referrer),
        ...(suggested
          ? { member: { id: suggested.user_id, name: suggested.display_name } }
          : {}),
      },
      added: NONE,
    },
    {
      key: "notes",
      label: WORDS.notes,
      form: firstOf([
        ...newestFirst(notes.form),
        ...(submission?.answers ?? []).map((line) => line.answer),
      ]),
      added: firstOf(newestFirst(notes.added)),
    },
  ];
  return rows.filter(
    (row) => row.form.text !== null || row.added.text !== null,
  );
}

function newestFirst(notes: readonly RushNote[]): string[] {
  return [...notes]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((note) => note.body);
}

function firstOf([first, ...rest]: readonly string[]): RushCompareCell {
  if (first === undefined) return NONE;
  return {
    text: first,
    kept: true,
    ...(rest.length > 0 ? { more: rest.length } : {}),
  };
}

/**
 * The strip on top of a prospect's thread, or `null` when nobody else may
 * be them. Anyone who can open the prospect reads it, since two members can
 * be texting one person; Compare is offered to a role that adds prospects
 * (`rush:add`), while a paid write is open, and never to the prospect
 * themself, so not until the viewer is known.
 */
export function useRushDuplicate({
  candidate,
  access,
  today,
  viewerId,
  hold,
}: Pick<
  RushProspectBodyProps,
  "candidate" | "access" | "today" | "viewerId" | "hold"
>) {
  const pipeline = useRushPipeline();
  const pair = rushDuplicatePair(candidate, pipeline.data?.candidates ?? []);
  // Which pair is open, so an answered one never opens the next by itself.
  const [comparing, setComparing] = useState<string | null>(null);
  if (!pair) return null;
  const key = `${pair.form.id}:${pair.added.id}`;
  const self =
    viewerId === null ||
    pair.form.user_id === viewerId ||
    pair.added.user_id === viewerId;
  return {
    pair,
    lead: WORDS.duplicate,
    /** What tells the other one apart: who added them, or when they signed up. */
    note:
      candidate.id === pair.form.id
        ? rushAddedByLine(pair.added)
        : WORDS.signedUp(rushInstantInSentence(pair.form.created_at, today)),
    canCompare: access.add && hold === null && !self,
    comparing: comparing === key,
    compare: () => setComparing(key),
    close: () => setComparing(null),
  };
}

export type RushCompareProps = {
  pair: RushDuplicatePair;
  /** The one whose page is open. */
  openId: string;
  stages: readonly RushStage[];
  access: RushPipelineAccess;
  viewerId: string | null;
  today: string;
  onClose: () => void;
};

/**
 * Compare: both prospects' rows, once the form and the notes are read, and
 * the two answers. Merge folds the sign-up into the hand-added prospect for
 * good and opens the one that remains (`onOpen`) when it isn't the open one,
 * with what was half-written about the other; it waits while the sign-up
 * holds a live bid, which the API refuses to merge. Different people drops
 * the question. A refusal closes Compare and is said the app's own way
 * (`failed`), and an answer stays pending until the list is read again, so a
 * second press can't undo the first.
 */
export function useRushCompare({
  pair,
  openId,
  stages,
  access,
  viewerId,
  today,
  onClose,
  onOpen,
  failed,
}: RushCompareProps & {
  onOpen: (candidateId: string) => void;
  failed: RushWriteFailed;
}) {
  const { form, added } = pair;
  const reads = (candidate: RushPipelineCandidate) =>
    rushNotesMode(access, candidate.user_id, viewerId)?.read === true;
  const submission = useCandidateForm(form.id);
  const formNotes = useRushNotes(form.id, { enabled: reads(form) });
  const addedNotes = useRushNotes(added.id, { enabled: reads(added) });
  const needed = [
    submission,
    ...(reads(form) ? [formNotes] : []),
    ...(reads(added) ? [addedNotes] : []),
  ];
  const broken = needed.find((read) => read.isError && read.data === undefined);

  const refused = (title: string) => (error: unknown) => {
    onClose();
    failed(title)(error);
  };
  const carryDrafts = useCarryRushDrafts();
  const merge = useLinkFormNamesake({
    onLinked: (remainingId) => {
      carryDrafts(form.id, remainingId);
      onClose();
      if (remainingId !== openId) onOpen(remainingId);
    },
    onRefused: refused(WORDS.failed.merge),
  });
  const different = useDismissFormNamesake({
    onRefused: refused(WORDS.failed.differentPeople),
  });

  return {
    heads: {
      form: WORDS.signedUp(rushInstantInSentence(form.created_at, today)),
      added: WORDS.added(rushInstantInSentence(added.created_at, today)),
    },
    error: broken?.error ?? null,
    retry: () => {
      for (const read of needed) if (read.isError) void read.refetch();
    },
    /** `null` until both prospects are read, so half of one is never merged. */
    rows: needed.some((read) => read.data === undefined)
      ? null
      : rushCompareRows({
          pair,
          stages,
          submission: submission.data ?? null,
          notes: {
            form: formNotes.data ?? [],
            added: addedNotes.data ?? [],
          },
          today,
        }),
    merge: {
      unmet:
        form.bid_state === "extended"
          ? WORDS.undoBidFirst
          : form.bid_state === "accepted"
            ? WORDS.undoJoinedFirst
            : null,
      pending: merge.isPending,
      run: () => {
        if (merge.isPending || different.isPending) return;
        merge.mutate(form.id);
      },
    },
    different: {
      pending: different.isPending,
      run: () => {
        if (merge.isPending || different.isPending) return;
        different.mutate(form.id, { onSuccess: onClose });
      },
    },
  };
}
