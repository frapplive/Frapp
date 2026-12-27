"use client";

import { useState, type ReactNode } from "react";
import {
  useMemberDisplayNames,
  type RushPipelineCandidate,
  type RushTag,
} from "@repo/hooks";
import { useCandidateForm } from "@repo/hooks/use-interest-form";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  RUSH_RATING_STEPS,
  rushSignUpRows,
  rushProspectSideRows,
  useRushProspectOwner,
  useRushProspectRating,
  useRushProspectTags,
  useRushSignUpReferrer,
  useRushTagSearch,
  type RushProspectOwnerProps,
  type RushProspectSideProps,
  type RushSignUpReferrer,
} from "@repo/hooks/rush-prospect-side";
import { RUSH_RATING_MAX } from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FactRow, Facts } from "../ui/fact-row";
import { useFailureToast } from "../ui/failure-toast";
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

/**
 * Their details, at the foot of their page: whose they are, what you rate
 * them, their tags, and what they gave on the sign-up form. Each is changed in
 * place and saved at once; a control shows only to a role that may use it
 * (`rushPipelineAccess`), and only while a paid write is open (`writable`),
 * else its row reads its value. What shows and what each writes is the
 * phone's too (`@repo/hooks/rush-prospect-side`).
 */
export function ProspectDetails(props: RushProspectSideProps) {
  const { candidate, access, writable } = props;
  const view = rushProspectSideRows(props);
  return (
    <>
      <section className={SECTION_CLASS}>
        <SectionHeader size="title" title={WORDS.details} />
        <Facts label={WORDS.details}>
          <FactRow
            label={WORDS.owner}
            control={<OwnerValue {...view.owner} />}
          />
          {access.rate ? (
            <FactRow
              label={WORDS.yourRating}
              control={<YourRating candidate={candidate} writable={writable} />}
            />
          ) : null}
        </Facts>
      </section>
      <Tags {...view.tags} />
      <SignUpForm candidate={candidate} canAnswer={view.canAnswerReferrer} />
    </>
  );
}

const SECTION_CLASS = "fr:flex fr:flex-col fr:gap-1.5";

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

/**
 * The owner (`useRushProspectOwner`): `rush:manage` picks any member or
 * nobody, as Pipedrive's and HubSpot's owner field does; `rush:add` claims
 * an unowned prospect or lets go of their own.
 */
function OwnerValue(props: RushProspectOwnerProps) {
  const { candidate } = props;
  const owner = useRushProspectOwner(props);
  useFailureToast(owner.failure, {
    track: "prospect-details: owner failed",
    retry: owner.retry,
  });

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
        says={() => owner.ownerWord ?? WORDS.noOwner}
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
            track="prospect-details: only word"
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
  return control;
}

/**
 * The viewer's own stars (`useRushProspectRating`): each star is its own
 * button named for what it sets, so a keyboard reaches every value.
 */
function YourRating({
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
              lit ? "fr:text-accent-text" : "fr:text-text-faint",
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
    <section className={SECTION_CLASS}>
      <SectionHeader size="title" title={WORDS.tags} />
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
      track="prospect-details: tags"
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
 * them. Read for everyone, since someone added by hand has one once a
 * sign-up is merged into them; until it is read, nothing shows for a
 * hand-added prospect, since most have none to load or to fail.
 */
function SignUpForm({
  candidate,
  canAnswer,
}: {
  candidate: RushPipelineCandidate;
  canAnswer: boolean;
}) {
  const form = useCandidateForm(candidate.id);
  let body: ReactNode;
  if (!form.data && candidate.origin !== "pnm") return null;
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
    body = (
      <Facts label={WORDS.fromForm}>
        {rushSignUpRows(form.data).map(
          ({ key, label, value, href, referrer }) =>
            href ? (
              <FactRow key={key} label={label} value={value} href={href} />
            ) : (
              <FactRow
                key={key}
                label={label}
                control={
                  referrer ? (
                    <Referrer
                      candidateId={candidate.id}
                      referrer={referrer}
                      canAnswer={canAnswer}
                    />
                  ) : (
                    // All of it: an answer can be a paragraph.
                    <Value>{value}</Value>
                  )
                }
              />
            ),
        )}
      </Facts>
    );
  }
  return (
    <section className={SECTION_CLASS}>
      <SectionHeader size="title" title={WORDS.fromForm} />
      {body}
    </section>
  );
}

/**
 * The member the form matched to "Who referred you?": their face and name,
 * then yes or not them for a role that adds prospects. Once someone said
 * yes the green check takes yes's place, and not them stays, so a wrong yes
 * can be taken back. What the prospect typed sits under it when it reads
 * differently.
 */
function Referrer({
  candidateId,
  referrer: { member, typed, confirmed },
  canAnswer,
}: {
  candidateId: string;
  referrer: RushSignUpReferrer;
  canAnswer: boolean;
}) {
  const faces = useMemberDisplayNames();
  const answer = useRushSignUpReferrer(candidateId, failed);
  return (
    <div className="fr:min-w-0 fr:py-2">
      <span className="fr:flex fr:min-h-control-small fr:items-center fr:gap-2">
        <Face
          size="small"
          name={member.name}
          src={faces.avatarFor(member.id)}
          tint={faces.avatarTintFor(member.id)}
        />
        <Value>{member.name}</Value>
        {confirmed ? (
          <StatusSymbol status="done" word={WORDS.referrerConfirmed} />
        ) : null}
        {canAnswer ? (
          <span className="fr:flex fr:shrink-0">
            {confirmed ? null : (
              <IconButton
                size="small"
                label={WORDS.confirmReferrer(member.name)}
                word={WORDS.confirm}
                track="prospect-details: confirm referrer"
                aria-disabled={answer.pending || undefined}
                onClick={answer.confirm}
              >
                <S.check aria-hidden="true" />
              </IconButton>
            )}
            <IconButton
              size="small"
              label={WORDS.notReferrer(member.name)}
              word={WORDS.notThem}
              track="prospect-details: not the referrer"
              aria-disabled={answer.pending || undefined}
              onClick={answer.drop}
            >
              <S.close aria-hidden="true" />
            </IconButton>
          </span>
        ) : null}
      </span>
      {typed && !confirmed ? (
        <span className="fr:text-meta fr:break-words fr:text-text-muted">
          {WORDS.typedReferrer(typed)}
        </span>
      ) : null}
    </div>
  );
}
