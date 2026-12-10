"use client";

import { useState, type ReactNode } from "react";
import { Plus, Star, ThumbsUp, X } from "lucide-react";
import {
  RUSH_NEEDS_FOLLOW_UP,
  rushStageLabel,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushTag,
} from "@repo/hooks";
import { useCandidateForm } from "@repo/hooks/use-interest-form";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  RUSH_RATING_STEPS,
  rushFormReferrer,
  rushProspectPickStage,
  rushProspectSideView,
  useRushFollowUpNote,
  useRushProspectFollowUp,
  useRushProspectOwner,
  useRushProspectRating,
  useRushProspectTags,
  useRushProspectVote,
  useRushTagSearch,
  type RushProspectFollowUpProps,
  type RushProspectMember,
  type RushProspectOwnerProps,
  type RushProspectSideProps,
} from "@repo/hooks/rush-prospect-side";
import { RUSH_FOLLOW_UP_NOTE_MAX, RUSH_RATING_MAX } from "@repo/validation";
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
import { failed } from "./failed";

/** A member the owner picker offers (`rushMemberOptions`). */
export type ProspectMember = RushProspectMember;

export type ProspectSideProps = RushProspectSideProps;

/**
 * A prospect's side column (R14Prospect, #6457 step 3G4): the rows a
 * recruiter works them by (Stage, Owner, Follow-up), what the chapter
 * thinks of them, their tags, and what they gave on the sign-up form. Each
 * row is changed in place and saved at once, as the legacy panel's are; a
 * control shows only to a role that may use it (`rushPipelineAccess`), and
 * only while a paid write is open (`writable`), else the row reads its value.
 * What shows and what each row writes is the phone's too
 * (`@repo/hooks/rush-prospect-side`). The bid is the pane's: its strip under
 * the header and its main button (`bid-strip.tsx`, step 3G5).
 */
export function ProspectSide(props: ProspectSideProps) {
  const { candidate, stages, tags, access, today, viewerId, members } = props;
  const { writable, onMove } = props;
  const view = rushProspectSideView(props);
  const name = candidate.display_name;

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
        <PropertyRow label={WORDS.stage}>
          {view.canMove ? (
            <Picker
              label={WORDS.stageOf(name)}
              value={candidate.stage}
              options={view.stageOptions}
              onChange={(key) =>
                rushProspectPickStage(candidate, stages, key, onMove)
              }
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
          />
        </PropertyRow>
        {view.closed ? null : (
          <PropertyRow label={WORDS.followUp}>
            <FollowUpValue
              candidate={candidate}
              canEdit={view.canEditFollowUp}
              stale={view.stale}
              today={today}
              viewerId={viewerId}
            />
          </PropertyRow>
        )}
      </dl>

      {view.thinks ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={WORDS.thinks} />
          <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
            {access.vote ? (
              <PropertyRow label={WORDS.yourRating}>
                <Rating candidate={candidate} writable={writable} />
              </PropertyRow>
            ) : null}
            {view.results ? (
              <PropertyRow label={WORDS.everyone}>
                <Value>{view.results}</Value>
              </PropertyRow>
            ) : null}
            {view.showVotes ? (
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
        canTag={view.canTag}
        canCreate={view.canCreateTag}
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
 * The owner (`useRushProspectOwner`): `rush:manage` picks any member or
 * nobody, as Pipedrive's and HubSpot's owner field does; `rush:add` claims
 * an unowned prospect or lets go of their own.
 */
function OwnerValue(props: RushProspectOwnerProps) {
  const { candidate } = props;
  const owner = useRushProspectOwner(props);

  const faceOf = (id: string, name: string) => (
    <Face
      size="small"
      name={name}
      src={owner.faces.avatarFor(id)}
      tint={owner.faces.avatarTintFor(id)}
    />
  );

  let control: ReactNode;
  if (owner.picker) {
    const options: PickerOption<string>[] = owner.choices.map((choice) => ({
      value: choice.ownerId ?? "",
      label: choice.label,
      lead: choice.ownerId
        ? faceOf(choice.ownerId, choice.ownerName ?? "")
        : undefined,
    }));
    control = (
      <Picker
        label={WORDS.ownerOf(candidate.display_name)}
        value={candidate.owner_id ?? null}
        placeholder={WORDS.noOwner}
        options={options}
        onChange={owner.pick}
      />
    );
  } else {
    const only = owner.only;
    control = (
      <span className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-2">
        {candidate.owner_id ? (
          <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
            {faceOf(candidate.owner_id, candidate.owner_name ?? "")}
            <Value>{owner.mine ? WORDS.you : candidate.owner_name}</Value>
          </span>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {only ? (
          <Button
            size="small"
            pending={owner.pending}
            onClick={() => owner.save(only)}
          >
            {only.ownerId ? WORDS.claim : WORDS.letGo}
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <>
      {control}
      {owner.problem ? <Problem>{owner.problem}</Problem> : null}
    </>
  );
}

/**
 * The follow-up (`useRushProspectFollowUp`): what to do is saved on Enter
 * or on leaving the field, and Escape puts it back.
 */
function FollowUpValue({
  candidate,
  canEdit,
  stale,
  today,
  viewerId,
}: RushProspectFollowUpProps) {
  const followUp = useRushProspectFollowUp({
    candidate,
    today,
    viewerId,
    failed,
  });
  const { on, forWhom } = followUp;

  if (!canEdit) {
    return on ? (
      <>
        <Value>{followUp.line}</Value>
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
          max={followUp.max}
          onChange={followUp.saveDay}
        />
        {on ? (
          <IconButton
            size="small"
            label={WORDS.clearFollowUp}
            disabled={followUp.clearing}
            onClick={followUp.clear}
          >
            <X aria-hidden="true" />
          </IconButton>
        ) : stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </span>
      {on ? (
        <FollowUpNote
          key={followUp.noteKey}
          saved={candidate.follow_up_note ?? ""}
          onSave={followUp.saveNote}
        />
      ) : null}
      {forWhom && on ? <Value muted>{forWhom}</Value> : null}
      {followUp.problem ? <Problem>{followUp.problem}</Problem> : null}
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
  const note = useRushFollowUpNote(saved, onSave);
  return (
    <TextField
      size="base"
      aria-label={WORDS.whatToDo}
      placeholder={WORDS.whatToDo}
      value={note.typed}
      maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
      autoComplete="off"
      onChange={(event) => note.setTyped(event.target.value)}
      onBlur={note.commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          note.commit();
        } else if (event.key === "Escape") {
          event.stopPropagation();
          note.reset();
        }
      }}
    />
  );
}

/**
 * The viewer's own stars (`useRushProspectRating`): each star is its own
 * button named for what it sets, so a keyboard reaches every value.
 */
function Rating({
  candidate,
  writable,
}: {
  candidate: RushPipelineCandidate;
  writable: boolean;
}) {
  const { value, rate } = useRushProspectRating(candidate, failed);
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
      {RUSH_RATING_STEPS.map((step) => {
        const lit = value !== null && step <= value;
        return (
          <button
            key={step}
            type="button"
            aria-pressed={value === step}
            aria-label={WORDS.rateStep(step, RUSH_RATING_MAX)}
            onClick={() => rate(step)}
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

/** The vote (`useRushProspectVote`): Vote, then Voted. */
function Votes({
  candidate,
  access,
  writable,
}: {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  writable: boolean;
}) {
  const { count, pending, vote } = useRushProspectVote(
    candidate,
    access,
    failed,
  );
  return (
    <span className="fr:flex fr:items-center fr:gap-2">
      {access.vote ? (
        candidate.viewer_has_voted ? (
          <Chip
            tone="on"
            lead={
              <ThumbsUp aria-hidden="true" className="fr:size-icon-small" />
            }
          >
            {WORDS.voted}
          </Chip>
        ) : writable ? (
          <Button size="small" pending={pending} onClick={vote}>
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
 * The prospect's tags (`useRushProspectTags`). Add opens the chapter's
 * other tags with a search line; a role that manages recruitment can also
 * create one there.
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
  const { applied, addable, add, remove } = useRushProspectTags(
    candidate,
    tags,
    failed,
  );
  if (applied.length === 0 && !canTag) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={WORDS.tags} />
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
        {applied.map((tag) => (
          <Chip
            key={tag.id}
            onRemove={canTag ? () => remove(tag.id) : undefined}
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
            onAdd={add}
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
  const [open, setOpen] = useState(false);
  const search = useRushTagSearch({
    addable,
    all,
    canCreate,
    onAdd,
    onDone: () => setOpen(false),
    failed,
  });
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) search.reset();
      }}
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
          value={search.query}
          onChange={(event) => search.setQuery(event.target.value)}
        />
        <ul className="fr:m-0 fr:flex fr:max-h-picker-list fr:list-none fr:flex-col fr:overflow-y-auto fr:p-0">
          {search.shown.map((tag) => (
            <li key={tag.id}>
              <button
                type="button"
                onClick={() => search.pick(tag.id)}
                className={cn(TAG_ROW_CLASS, FOCUS_CLASS)}
              >
                {tag.label}
              </button>
            </li>
          ))}
          {search.offerCreate ? (
            <li>
              <button
                type="button"
                disabled={search.creating}
                onClick={search.create}
                className={cn(TAG_ROW_CLASS, FOCUS_CLASS)}
              >
                <Plus aria-hidden="true" className="fr:size-icon-small" />
                {WORDS.createTag(search.typed)}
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
    const referrer = rushFormReferrer(submission);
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
