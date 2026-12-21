"use client";

import { useState, type ReactNode } from "react";
import { replaceAddress } from "@/lib/address/address";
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
  rushProspectPickStage,
  rushProspectSideRows,
  useRushFollowUpNote,
  useRushProspectFollowUp,
  useRushProspectOwner,
  useRushProspectRating,
  useRushProspectTags,
  useRushProspectVote,
  useRushSignUpAnswers,
  useRushTagSearch,
  type RushProspectFollowUpProps,
  type RushProspectMember,
  type RushProspectOwnerProps,
  type RushProspectSideProps,
  type RushSignUpSubmission,
} from "@repo/hooks/rush-prospect-side";
import {
  RUSH_FOLLOW_UP_NOTE_MAX,
  RUSH_RATING_MAX,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { Picker, type PickerOption } from "../ui/picker";
import { Popover } from "../ui/popover";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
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
  const { candidate, stages, access, writable, onMove } = props;
  const view = rushProspectSideRows(props);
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
          <OwnerValue {...view.owner} />
        </PropertyRow>
        {view.followUp ? (
          <PropertyRow label={WORDS.followUp}>
            <FollowUpValue {...view.followUp} />
          </PropertyRow>
        ) : null}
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

      <Tags {...view.tags} />

      <SignUpForm
        candidate={candidate}
        stages={stages}
        access={access}
        writable={writable}
      />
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
    const options: PickerOption<string>[] = owner.options(faceOf);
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
            <Value>{owner.ownerWord}</Value>
          </span>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {only ? (
          <Button
            track="prospect-side: only word"
            size="small"
            pending={owner.pending}
            onClick={() => owner.save(only)}
          >
            {owner.onlyWord}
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
function FollowUpValue(props: RushProspectFollowUpProps) {
  const { candidate, canEdit, stale, today } = props;
  const followUp = useRushProspectFollowUp({ ...props, failed });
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
            <S.close aria-hidden="true" />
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
            <S.star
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
              <S.thumbsUp aria-hidden="true" className="fr:size-icon-small" />
            }
          >
            {WORDS.voted}
          </Chip>
        ) : writable ? (
          <Button size="small" pending={pending} onClick={vote}>
            <S.thumbsUp aria-hidden="true" className="fr:size-icon-small" />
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
  const { applied, addable, add, remove, ...shows } = useRushProspectTags(
    candidate,
    tags,
    failed,
    { canTag, canCreate },
  );
  if (shows.hidden) return null;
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
        {shows.canAdd ? (
          <TagAdder
            name={candidate.display_name}
            addable={addable}
            all={tags}
            canCreate={canCreate}
            onAdd={add}
          />
        ) : null}
        {shows.noTags ? (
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
      track="prospect-side: tags"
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
          <S.plus aria-hidden="true" className="fr:size-icon-small" />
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
                <S.plus aria-hidden="true" className="fr:size-icon-small" />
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
 * What a prospect gave on the chapter's sign-up form (`rush:view`), in the
 * board's order: class, their answers, who referred them, then how to reach
 * them. A form prospect's own, or a hand-added one's once a form prospect
 * was linked to them; a hand-added one with none draws nothing, not while
 * loading and not on a failed read. Above the rows, the ask whether a
 * hand-added namesake is the same person, as Google Contacts' "Merge & fix"
 * and HubSpot's duplicate prompt ask it; the referrer row carries its own
 * Confirm and Not them (`useRushSignUpAnswers`).
 */
function SignUpForm({
  candidate,
  stages,
  access,
  writable,
}: {
  candidate: RushPipelineCandidate;
  stages: RushProspectSideProps["stages"];
  access: RushPipelineAccess;
  writable: boolean;
}) {
  const form = useCandidateForm(candidate.id);
  const signedUp = candidate.origin === "pnm";
  let body: ReactNode;
  if (form.isPending) {
    if (!signedUp) return null;
    body = (
      <Skeleton label={WORDS.fromForm}>
        <div className="fr:flex fr:flex-col fr:gap-3 fr:py-1">
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" />
        </div>
      </Skeleton>
    );
  } else if (form.isError) {
    if (!signedUp) return null;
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
    body = (
      <SignUpAnswers
        candidate={candidate}
        stages={stages}
        submission={form.data}
        access={access}
        writable={writable}
      />
    );
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.fromForm} />
      {body}
    </section>
  );
}

/** The section's rows and its asks, once the form has loaded. */
function SignUpAnswers({
  candidate,
  stages,
  submission,
  access,
  writable,
}: {
  candidate: RushPipelineCandidate;
  stages: RushProspectSideProps["stages"];
  submission: RushSignUpSubmission;
  access: RushPipelineAccess;
  writable: boolean;
}) {
  const answers = useRushSignUpAnswers({
    candidate,
    stages,
    submission,
    access,
    writable,
    // The prospect on screen is gone: open the one that remains in its place.
    onLinked: (id) =>
      replaceAddress({ [WEB_ADDRESS_PARAMS.rush.prospect]: id }),
    failed,
  });
  const namesake = answers.namesake;
  return (
    <>
      {namesake ? (
        <div className="fr:flex fr:flex-col fr:gap-2 fr:py-1">
          <div className="fr:flex fr:flex-col">
            <p className="fr:m-0 fr:text-label fr:break-words fr:text-text">
              {namesake.ask}
            </p>
            {namesake.facts ? (
              <p className="fr:m-0 fr:text-meta fr:break-words fr:text-text-muted">
                {namesake.facts}
              </p>
            ) : null}
          </div>
          <div className="fr:flex fr:flex-wrap fr:gap-2">
            <Button
              size="small"
              unmet={namesake.held}
              pending={answers.namesakePending}
              onClick={answers.askLink}
            >
              {WORDS.samePerson}
            </Button>
            <Button
              size="small"
              aria-label={WORDS.notNamesake(namesake.name)}
              track="prospect-side: not namesake"
              pending={answers.namesakePending}
              onClick={answers.notNamesake}
            >
              {WORDS.notThem}
            </Button>
          </div>
          <Dialog
            open={answers.asking}
            onOpenChange={(open) => !open && answers.cancelLink()}
            busy={answers.namesakePending}
            title={WORDS.linkQuestion}
            line={WORDS.linkLine(namesake.name)}
            track="prospect-side: link question"
            actions={
              <>
                <Button size="small" onClick={answers.cancelLink}>
                  {WORDS.cancel}
                </Button>
                <Button
                  size="small"
                  variant="main"
                  pending={answers.namesakePending}
                  onClick={answers.link}
                >
                  {WORDS.link}
                </Button>
              </>
            }
          />
        </div>
      ) : null}
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-1">
        {answers.rows.map((row) => (
          <PropertyRow key={row.key} label={row.label}>
            {row.href ? (
              <a href={row.href} className={LINK_CLASS}>
                {row.value}
              </a>
            ) : (
              <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-1">
                <Value>{row.value}</Value>
                {row.confirmed ? (
                  <StatusSymbol status="done" word={WORDS.referrerConfirmed} />
                ) : null}
              </span>
            )}
            {row.typed ? <Value muted>{row.typed}</Value> : null}
            {row.confirm ? (
              <span className="fr:flex fr:flex-wrap fr:gap-2">
                <Button
                  size="small"
                  aria-label={WORDS.confirmReferrer(row.confirm.name)}
                  track="prospect-side: confirm referrer"
                  pending={answers.referrerPending}
                  onClick={answers.confirmReferrer}
                >
                  {WORDS.confirm}
                </Button>
                <Button
                  size="small"
                  aria-label={WORDS.notReferrer(row.confirm.name)}
                  track="prospect-side: not referrer"
                  pending={answers.referrerPending}
                  onClick={answers.notReferrer}
                >
                  {WORDS.notThem}
                </Button>
              </span>
            ) : null}
          </PropertyRow>
        ))}
      </dl>
    </>
  );
}

const LINK_CLASS = cn(
  "fr:min-w-0 fr:rounded-chip fr:text-label fr:break-words fr:text-text fr:underline fr:underline-offset-2",
  FOCUS_CLASS,
);
