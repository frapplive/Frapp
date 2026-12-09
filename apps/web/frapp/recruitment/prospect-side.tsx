"use client";

import { useState, type ReactNode } from "react";
import { Plus, Star, ThumbsUp, X } from "lucide-react";
import {
  RUSH_NEEDS_FOLLOW_UP,
  rushAppliedTags,
  rushBidLines,
  rushDayInSentence,
  rushFollowUpFor,
  rushOwnerProblem,
  rushRatingSummary,
  rushRowMark,
  rushStageLabel,
  useClearRushFollowUp,
  useCreateRushTag,
  useMemberDisplayNames,
  useRateRushCandidate,
  useSetRushCandidateTags,
  useSetRushFollowUp,
  useSetRushOwner,
  useVoteRushCandidate,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { useCandidateForm } from "@repo/hooks/use-interest-form";
import { errorCopy } from "@repo/hooks/error-copy";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushStageChoices,
} from "@repo/hooks/rush-prospect";
import {
  RUSH_FOLLOW_UP_AHEAD_DAYS,
  RUSH_FOLLOW_UP_NOTE_MAX,
  RUSH_RATING_MAX,
  RUSH_RATING_MIN,
  shiftRushDayKey,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Face } from "../ui/face";
import { TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { Picker, type PickerOption } from "../ui/picker";
import { Popover } from "../ui/popover";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";

/** A member the owner picker offers (`rushMemberOptions`). */
export type ProspectMember = { user_id: string; display_name: string };

export type ProspectSideProps = {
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
  members: readonly ProspectMember[];
  /** No paid-write hold: writes may be made now. */
  writable: boolean;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
};

const STEPS = Array.from(
  { length: RUSH_RATING_MAX - RUSH_RATING_MIN + 1 },
  (_, index) => RUSH_RATING_MIN + index,
);

function failed(title: string) {
  return (error: unknown) => toast({ line: `${title}. ${errorCopy(error)}` });
}

/**
 * A prospect's side column (R14Prospect, #6457 step 3G4): the rows a
 * recruiter works them by (Stage, Owner, Follow-up, Bid), what the chapter
 * thinks of them, their tags, and what they gave on the sign-up form. Each
 * row is changed in place and saved at once, as the legacy panel's are; a
 * control shows only to a role that may use it (`rushPipelineAccess`), and
 * only while a paid write is open (`writable`), else the row reads its value.
 * The bid is read here only: Bid out, Record and Rescind come in a later
 * step.
 */
export function ProspectSide({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  today,
  viewerId,
  members,
  writable,
  onMove,
}: ProspectSideProps) {
  const current = stages.find((stage) => stage.key === candidate.stage);
  const closed = current?.category === "closed";
  // Nobody works themself as a prospect (`rush.md` § Contacts, owner and
  // follow-ups).
  const self = viewerId !== null && candidate.user_id === viewerId;
  const name = candidate.display_name;
  const results = access.viewResults ? rushRatingSummary(candidate) : null;
  const showVotes =
    access.vote || (access.viewResults && candidate.vote_count !== undefined);
  const thinks = access.vote || results !== null || showVotes;

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
        <PropertyRow label={WORDS.stage}>
          {access.move && writable ? (
            <Picker
              label={WORDS.stageOf(name)}
              value={candidate.stage}
              options={rushStageChoices(candidate, stages).map((stage) => ({
                value: stage.key,
                label: stage.label,
              }))}
              onChange={(key) => {
                const stage = stages.find((s) => s.key === key);
                if (stage) onMove(candidate, [stage]);
              }}
            />
          ) : (
            <Value>{rushStageLabel(stages, candidate)}</Value>
          )}
        </PropertyRow>
        <PropertyRow label={WORDS.owner}>
          <OwnerValue
            candidate={candidate}
            access={access}
            viewerId={viewerId}
            members={members}
            writable={writable}
            self={self}
          />
        </PropertyRow>
        {closed ? null : (
          <PropertyRow label={WORDS.followUp}>
            <FollowUpValue
              candidate={candidate}
              canEdit={access.add && writable && !self}
              stale={rushRowMark(candidate, staleDays, today)?.tone === "stale"}
              today={today}
              viewerId={viewerId}
            />
          </PropertyRow>
        )}
        {access.bid || candidate.bid_state !== "none" ? (
          <PropertyRow label={WORDS.bid}>
            <BidValue candidate={candidate} today={today} />
          </PropertyRow>
        ) : null}
      </dl>

      {thinks ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={WORDS.thinks} />
          <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
            {access.vote ? (
              <PropertyRow label={WORDS.yourRating}>
                <Rating candidate={candidate} writable={writable} />
              </PropertyRow>
            ) : null}
            {results ? (
              <PropertyRow label={WORDS.everyone}>
                <Value>{results}</Value>
              </PropertyRow>
            ) : null}
            {showVotes ? (
              <PropertyRow label={WORDS.votes}>
                <Votes
                  candidate={candidate}
                  access={access}
                  writable={writable}
                />
              </PropertyRow>
            ) : null}
          </dl>
        </section>
      ) : null}

      <Tags
        candidate={candidate}
        tags={tags}
        canTag={access.writeNotes && writable}
        canCreate={access.manage && writable}
      />

      {candidate.origin === "pnm" ? (
        <SignUpForm candidateId={candidate.id} />
      ) : null}
    </div>
  );
}

/** One property: its label in the muted column, its value beside it. */
function PropertyRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="fr:flex fr:min-h-control-small fr:items-start fr:gap-3">
      <dt className="fr:w-time-column fr:shrink-0 fr:pt-1.5 fr:break-words fr:text-meta fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:justify-center fr:gap-1 fr:self-center">
        {children}
      </dd>
    </div>
  );
}

function Value({
  muted = false,
  children,
}: {
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "fr:min-w-0 fr:text-label fr:break-words",
        muted ? "fr:text-text-muted" : "fr:text-text",
      )}
    >
      {children}
    </span>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
      {children}
    </p>
  );
}

/**
 * The owner: a picker of the chapter's members for `rush:manage`, as
 * Pipedrive's and HubSpot's owner field is; for `rush:add`, Claim on an
 * unowned prospect and Let go on your own. A refusal is said under the row
 * in `rushOwnerProblem`'s words.
 */
function OwnerValue({
  candidate,
  access,
  viewerId,
  members,
  writable,
  self,
}: {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  viewerId: string | null;
  members: readonly ProspectMember[];
  writable: boolean;
  self: boolean;
}) {
  const setOwner = useSetRushOwner();
  const faces = useMemberDisplayNames();
  const [problem, setProblem] = useState<string | null>(null);
  const mine = viewerId !== null && candidate.owner_id === viewerId;

  const save = (ownerId: string | null, ownerName: string | null) => {
    setProblem(null);
    setOwner.mutate(
      { candidateId: candidate.id, ownerId, ownerName },
      {
        onError: (error) =>
          setProblem(rushOwnerProblem(error) ?? errorCopy(error)),
      },
    );
  };

  const faceOf = (id: string, name: string) => (
    <Face
      size="small"
      name={name}
      src={faces.avatarFor(id)}
      tint={faces.avatarTintFor(id)}
    />
  );

  let control: ReactNode;
  if (access.manage && writable) {
    const options: PickerOption<string>[] = [
      { value: "", label: WORDS.noOwner },
      ...members
        .filter((member) => member.user_id !== candidate.user_id)
        .map((member) => ({
          value: member.user_id,
          label:
            member.user_id === viewerId ? WORDS.you : member.display_name,
          lead: faceOf(member.user_id, member.display_name),
        })),
    ];
    // A former member who still owns them: their row, so the pill names them.
    if (
      candidate.owner_id &&
      !options.some((option) => option.value === candidate.owner_id)
    ) {
      options.push({
        value: candidate.owner_id,
        label: candidate.owner_name ?? WORDS.noOwner,
      });
    }
    control = (
      <Picker
        label={WORDS.ownerOf(candidate.display_name)}
        value={candidate.owner_id ?? ""}
        options={options}
        onChange={(id) =>
          save(
            id || null,
            id
              ? (members.find((member) => member.user_id === id)
                  ?.display_name ?? null)
              : null,
          )
        }
      />
    );
  } else {
    control = (
      <span className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-2">
        {candidate.owner_id ? (
          <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
            {faceOf(candidate.owner_id, candidate.owner_name ?? "")}
            <Value>{mine ? WORDS.you : candidate.owner_name}</Value>
          </span>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {writable && access.add && !candidate.owner_id && !self && viewerId ? (
          <Button
            size="small"
            pending={setOwner.isPending}
            onClick={() =>
              save(
                viewerId,
                members.find((member) => member.user_id === viewerId)
                  ?.display_name ?? null,
              )
            }
          >
            {WORDS.claim}
          </Button>
        ) : null}
        {writable && access.add && mine ? (
          <Button
            size="small"
            pending={setOwner.isPending}
            onClick={() => save(null, null)}
          >
            {WORDS.letGo}
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <>
      {control}
      {problem ? <Problem>{problem}</Problem> : null}
    </>
  );
}

/**
 * The follow-up: its day and what to do. `rush:add` picks the day (today up
 * to 180 days ahead), types what to do (saved on Enter or on leaving the
 * field, Escape puts it back) and clears it with the X. Who it's for is the
 * API's default: the one already set, else the owner, else whoever sets it.
 */
function FollowUpValue({
  candidate,
  canEdit,
  stale,
  today,
  viewerId,
}: {
  candidate: RushPipelineCandidate;
  canEdit: boolean;
  stale: boolean;
  today: string;
  viewerId: string | null;
}) {
  const setFollowUp = useSetRushFollowUp();
  const clear = useClearRushFollowUp();
  const [problem, setProblem] = useState<string | null>(null);
  const on = candidate.follow_up_on;
  const forWhom = rushFollowUpFor(candidate, viewerId);

  const save = (dueOn: string, note: string | null) => {
    setProblem(null);
    setFollowUp.mutate(
      {
        candidateId: candidate.id,
        dueOn,
        ...(note ? { note } : {}),
        ...(candidate.follow_up_user_id
          ? { forUserId: candidate.follow_up_user_id }
          : {}),
      },
      { onError: (error) => setProblem(errorCopy(error)) },
    );
  };

  if (!canEdit) {
    return on ? (
      <>
        <Value>
          {capitalize(rushDayInSentence(on, today))}
          {candidate.follow_up_note ? `, ${candidate.follow_up_note}` : ""}
        </Value>
        {forWhom ? <Value muted>{forWhom}</Value> : null}
      </>
    ) : (
      <span className="fr:flex fr:items-center fr:gap-1">
        <Value muted>{WORDS.none}</Value>
        {stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </span>
    );
  }

  return (
    <>
      <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-1">
        <DateField
          label={WORDS.followUp}
          value={on}
          placeholder={WORDS.pickDay}
          min={today}
          max={shiftRushDayKey(today, RUSH_FOLLOW_UP_AHEAD_DAYS)}
          onChange={(day) => save(day, candidate.follow_up_note)}
        />
        {on ? (
          <IconButton
            size="small"
            label={WORDS.clearFollowUp}
            disabled={clear.isPending}
            onClick={() =>
              clear.mutate(candidate.id, {
                onError: failed(WORDS.failed.clearFollowUp),
              })
            }
          >
            <X aria-hidden="true" />
          </IconButton>
        ) : stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </span>
      {on ? (
        <FollowUpNote
          // A new note from the server starts the field over.
          key={`${candidate.id}:${candidate.follow_up_note ?? ""}`}
          saved={candidate.follow_up_note ?? ""}
          onSave={(note) => save(on, note || null)}
        />
      ) : null}
      {forWhom && on ? <Value muted>{forWhom}</Value> : null}
      {problem ? <Problem>{problem}</Problem> : null}
    </>
  );
}

function FollowUpNote({
  saved,
  onSave,
}: {
  saved: string;
  onSave: (note: string) => void;
}) {
  const [text, setText] = useState(saved);
  const commit = () => {
    const next = text.trim();
    if (next !== saved) onSave(next);
  };
  return (
    <TextField
      size="base"
      aria-label={WORDS.whatToDo}
      placeholder={WORDS.whatToDo}
      value={text}
      maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
      autoComplete="off"
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          event.stopPropagation();
          setText(saved);
        }
      }}
    />
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The bid, read only: its state first, in `rushBidLines`' words. */
function BidValue({
  candidate,
  today,
}: {
  candidate: RushPipelineCandidate;
  today: string;
}) {
  const lines = rushBidLines(candidate, today);
  if (!lines) return <Value muted>{WORDS.noneYet}</Value>;
  return (
    <>
      <Value>{lines.title}</Value>
      {lines.detail ? <Value muted>{lines.detail}</Value> : null}
    </>
  );
}

/**
 * The viewer's own 1-to-5 stars (`rush:vote`): a press saves at once, and
 * each star is its own button named for what it sets, so a keyboard reaches
 * every value. Nobody's rating is shown by name.
 */
function Rating({
  candidate,
  writable,
}: {
  candidate: RushPipelineCandidate;
  writable: boolean;
}) {
  const rate = useRateRushCandidate();
  const value = candidate.viewer_rating ?? null;
  if (!writable) {
    return (
      <Value muted={value === null}>
        {WORDS.yourRatingIs(value, RUSH_RATING_MAX)}
      </Value>
    );
  }
  return (
    <div
      role="group"
      aria-label={WORDS.ratingOf(candidate.display_name)}
      className="fr:flex fr:items-center"
    >
      {STEPS.map((step) => {
        const lit = value !== null && step <= value;
        return (
          <button
            key={step}
            type="button"
            aria-pressed={value === step}
            aria-label={WORDS.rateStep(step, RUSH_RATING_MAX)}
            onClick={() =>
              rate.mutate(
                { candidateId: candidate.id, rating: step },
                { onError: failed(WORDS.failed.rating) },
              )
            }
            className={cn(
              "fr:grid fr:size-control-small fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:transition-colors fr:hover:bg-fill-hover",
              lit ? "fr:text-text" : "fr:text-text-faint",
              FOCUS_CLASS,
            )}
          >
            <Star
              aria-hidden="true"
              fill={lit ? "currentColor" : "none"}
              className="fr:size-icon-small"
            />
          </button>
        );
      })}
    </div>
  );
}

/**
 * The vote (`rush:vote`): Vote until you have, then Voted, with no unvote,
 * as the API has none. How many have voted shows only to a role that sees
 * results; the room never sees who.
 */
function Votes({
  candidate,
  access,
  writable,
}: {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  writable: boolean;
}) {
  const vote = useVoteRushCandidate();
  const count = access.viewResults ? candidate.vote_count : undefined;
  return (
    <span className="fr:flex fr:items-center fr:gap-2">
      {access.vote ? (
        candidate.viewer_has_voted ? (
          <Chip tone="on" lead={<ThumbsUp aria-hidden="true" className="fr:size-icon-small" />}>
            {WORDS.voted}
          </Chip>
        ) : writable ? (
          <Button
            size="small"
            pending={vote.isPending}
            onClick={() =>
              vote.mutate(candidate.id, { onError: failed(WORDS.failed.vote) })
            }
          >
            <ThumbsUp aria-hidden="true" className="fr:size-icon-small" />
            {WORDS.vote}
          </Button>
        ) : null
      ) : null}
      {count !== undefined ? (
        <span className="fr:text-label fr:text-text-muted fr:tabular-nums">
          {count}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The prospect's tags (`rush:notes` to change them), in the chapter's
 * order. Add opens the chapter's other tags with a search line; a role that
 * manages recruitment can also create one there.
 */
function Tags({
  candidate,
  tags,
  canTag,
  canCreate,
}: {
  candidate: RushPipelineCandidate;
  tags: readonly RushTag[];
  canTag: boolean;
  canCreate: boolean;
}) {
  const setTags = useSetRushCandidateTags();
  const applied = rushAppliedTags(candidate.tag_ids, tags);
  const addable = tags.filter((tag) => !candidate.tag_ids.includes(tag.id));
  const change = (input: { add?: string; remove?: string }) =>
    setTags.change(
      { candidateId: candidate.id, ...input },
      { onError: failed(WORDS.failed.tags) },
    );
  if (applied.length === 0 && !canTag) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={WORDS.tags} />
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
        {applied.map((tag) => (
          <Chip
            key={tag.id}
            onRemove={canTag ? () => change({ remove: tag.id }) : undefined}
            removeLabel={canTag ? `Remove ${tag.label}` : undefined}
          >
            {tag.label}
          </Chip>
        ))}
        {canTag && (addable.length > 0 || canCreate) ? (
          <TagAdder
            name={candidate.display_name}
            addable={addable}
            all={tags}
            canCreate={canCreate}
            onAdd={(id) => change({ add: id })}
          />
        ) : null}
        {canTag && tags.length === 0 && !canCreate ? (
          <span className="fr:text-meta fr:text-text-muted">
            {WORDS.noTags}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function TagAdder({
  name,
  addable,
  all,
  canCreate,
  onAdd,
}: {
  name: string;
  addable: readonly RushTag[];
  all: readonly RushTag[];
  canCreate: boolean;
  onAdd: (id: string) => void;
}) {
  const create = useCreateRushTag();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const shown = typed
    ? addable.filter((tag) => matchesWordStarts(tag.label, typed))
    : addable;
  const exists = all.some(
    (tag) => tag.label.toLowerCase() === typed.toLowerCase(),
  );
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      label={`${WORDS.tags}, ${name}`}
      width="content"
      padded={false}
      className="fr:w-menu"
      trigger={
        <Button size="small" aria-label={`${WORDS.addTag} a tag to ${name}`}>
          <Plus aria-hidden="true" className="fr:size-icon-small" />
          {WORDS.addTag}
        </Button>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-1 fr:p-1.5">
        <TextField
          size="base"
          autoFocus
          aria-label={WORDS.findTag}
          placeholder={WORDS.findTag}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="fr:m-0 fr:flex fr:max-h-picker-list fr:list-none fr:flex-col fr:overflow-y-auto fr:p-0">
          {shown.map((tag) => (
            <li key={tag.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(tag.id);
                  close();
                }}
                className={cn(TAG_ROW_CLASS, FOCUS_CLASS)}
              >
                {tag.label}
              </button>
            </li>
          ))}
          {canCreate && typed && !exists ? (
            <li>
              <button
                type="button"
                disabled={create.isPending}
                onClick={() =>
                  create.mutate(typed, {
                    onSuccess: (tag) => onAdd(tag.id),
                    onError: failed(WORDS.failed.createTag),
                    onSettled: close,
                  })
                }
                className={cn(TAG_ROW_CLASS, FOCUS_CLASS)}
              >
                <Plus aria-hidden="true" className="fr:size-icon-small" />
                {WORDS.createTag(typed)}
              </button>
            </li>
          ) : null}
        </ul>
      </div>
    </Popover>
  );
}

const TAG_ROW_CLASS =
  "fr:flex fr:min-h-menu-row fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2.5 fr:py-1.5 fr:text-left fr:font-sans fr:text-label fr:font-medium fr:text-text fr:hover:bg-fill-active";

/**
 * What a prospect gave on the chapter's sign-up form (`rush:view`), only
 * for one their own form created, in the board's order: class, their
 * answers, who referred them, then how to reach them.
 */
function SignUpForm({ candidateId }: { candidateId: string }) {
  const form = useCandidateForm(candidateId);
  let body: ReactNode;
  if (form.isPending) {
    body = (
      <Skeleton label={WORDS.fromForm}>
        <div className="fr:flex fr:flex-col fr:gap-3 fr:py-1">
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" />
        </div>
      </Skeleton>
    );
  } else if (form.isError) {
    body = (
      <ErrorCard
        title={WORDS.cantLoadForm}
        error={form.error}
        onRetry={() => void form.refetch()}
      />
    );
  } else if (!form.data) {
    return null;
  } else {
    const submission = form.data;
    const referrer =
      submission.referrer_suggestion?.display_name ?? submission.referrer_text;
    body = (
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
        {submission.class_year ? (
          <PropertyRow label={WORDS.classYear}>
            <Value>{String(submission.class_year)}</Value>
          </PropertyRow>
        ) : null}
        {submission.answers.map((line, index) => (
          <PropertyRow key={index} label={line.question}>
            <Value>{line.answer}</Value>
          </PropertyRow>
        ))}
        {referrer ? (
          <PropertyRow label={WORDS.referredBy}>
            <Value>{referrer}</Value>
          </PropertyRow>
        ) : null}
        {submission.phone ? (
          <PropertyRow label={WORDS.phone}>
            <a href={`tel:${submission.phone}`} className={LINK_CLASS}>
              {submission.phone}
            </a>
          </PropertyRow>
        ) : null}
        <PropertyRow label={WORDS.email}>
          <a href={`mailto:${submission.email}`} className={LINK_CLASS}>
            {submission.email}
          </a>
        </PropertyRow>
      </dl>
    );
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.fromForm} />
      {body}
    </section>
  );
}

const LINK_CLASS = cn(
  "fr:min-w-0 fr:rounded-chip fr:text-label fr:break-words fr:text-text fr:underline fr:underline-offset-2",
  FOCUS_CLASS,
);
