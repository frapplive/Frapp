import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  RUSH_NEEDS_FOLLOW_UP,
  rushAppliedTags,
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
import {
  rushGiveToChoices,
  type RushGiveToChoice,
} from "@repo/hooks/rush-list";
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
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Face } from "../ui/face";
import { SearchField, TextField } from "../ui/field";
import { Picker, type PickerOption } from "../ui/picker";
import { Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { failed } from "./failed";

/** A member the owner picker offers (`rushMemberOptions`). */
type ProspectMember = { user_id: string; display_name: string };

export type ProspectDetailsProps = {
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

/**
 * A prospect's details in a sheet (#6457 step 3G8), web's side column
 * (`apps/web/frapp/recruitment/prospect-side.tsx`) on the phone, in its
 * order: the rows a recruiter works them by (Stage, Owner, Follow-up), what
 * the chapter thinks of them, their tags, and what they gave on the sign-up
 * form. Each row is changed in place and saved at once; a control shows
 * only to a role that may use it (`rushPipelineAccess`), and only while a
 * paid write is open (`writable`), else the row reads its value.
 */
export function ProspectDetailsSheet({
  open,
  onClose,
  title,
  ...props
}: ProspectDetailsProps & {
  open: boolean;
  onClose: () => void;
  title: string;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      label={WORDS.moreFor(props.candidate.display_name)}
      height="tall"
    >
      <ProspectDetails {...props} />
    </Sheet>
  );
}

function ProspectDetails({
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
}: ProspectDetailsProps) {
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
    <View style={styles.body}>
      <View style={styles.rows}>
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
      </View>

      {thinks ? (
        <View style={styles.section}>
          <SectionHeader title={WORDS.thinks} />
          <View style={styles.rows}>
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
          </View>
        </View>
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
    </View>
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
    <View style={styles.property}>
      <Text style={styles.propertyLabel}>{label}</Text>
      <View style={styles.propertyValue}>{children}</View>
    </View>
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
    <Text style={[styles.value, muted && styles.valueMuted]} selectable>
      {children}
    </Text>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.problem}>
      {children}
    </Text>
  );
}

/**
 * The owner, by the owner rule `rushGiveToChoices` holds for the List's Give
 * to too: `rush:manage` picks any member (the current owner leads the list)
 * or nobody; `rush:add` claims an unowned prospect or lets go of their own.
 * A refusal is said under the row in `rushOwnerProblem`'s words.
 */
function OwnerValue({
  candidate,
  access,
  viewerId,
  members,
  writable,
}: {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  viewerId: string | null;
  members: readonly ProspectMember[];
  writable: boolean;
}) {
  const setOwner = useSetRushOwner();
  const faces = useMemberDisplayNames();
  const [problem, setProblem] = useState<string | null>(null);
  const mine = viewerId !== null && candidate.owner_id === viewerId;
  const choices = writable
    ? rushGiveToChoices(candidate, members, access, viewerId, {
        withCurrent: true,
      })
    : [];

  const save = (choice: RushGiveToChoice) => {
    setProblem(null);
    setOwner.mutate(
      {
        candidateId: candidate.id,
        ownerId: choice.ownerId,
        ownerName: choice.ownerName,
      },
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
  if (access.manage && choices.length > 0) {
    // The picker's empty value is nobody, as web's is.
    const options: PickerOption<string>[] = choices.map((choice) => ({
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
        onChange={(id) => {
          const choice = choices.find((c) => (c.ownerId ?? "") === id);
          if (choice) save(choice);
        }}
      />
    );
  } else {
    // `rush:add` alone: one choice at most, the viewer (Claim) or nobody
    // (Let go).
    const only = access.manage ? undefined : choices[0];
    control = (
      <View style={styles.inline}>
        {candidate.owner_id ? (
          <View style={styles.inline}>
            {faceOf(candidate.owner_id, candidate.owner_name ?? "")}
            <Value>{mine ? WORDS.you : candidate.owner_name}</Value>
          </View>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {only ? (
          <Button
            size="base"
            label={only.ownerId ? WORDS.claim : WORDS.letGo}
            pending={setOwner.isPending}
            onPress={() => save(only)}
          />
        ) : null}
      </View>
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
 * to 180 days ahead), types what to do (saved on leaving the field) and
 * clears it with the X. Who it's for is the API's default: the one already
 * set, else the owner, else whoever sets it.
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
      <View style={styles.inline}>
        <Value muted>{WORDS.none}</Value>
        {stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </View>
    );
  }

  return (
    <>
      <View style={styles.inline}>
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
            size="base"
            symbol="close"
            label={WORDS.clearFollowUp}
            onPress={() => {
              if (clear.isPending) return;
              clear.mutate(candidate.id, {
                onError: failed(WORDS.failed.clearFollowUp),
              });
            }}
          />
        ) : stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </View>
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
  const [typed, setTyped] = useState(saved);
  const commit = () => {
    const next = typed.trim();
    if (next !== saved) onSave(next);
  };
  return (
    <TextField
      size="base"
      accessibilityLabel={WORDS.whatToDo}
      placeholder={WORDS.whatToDo}
      value={typed}
      maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
      autoComplete="off"
      returnKeyType="done"
      onChangeText={setTyped}
      onBlur={commit}
      onSubmitEditing={commit}
    />
  );
}

function capitalize(line: string): string {
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The viewer's own 1-to-5 stars (`rush:vote`): a press saves at once, and
 * each star is its own button named for what it sets. Nobody's rating is
 * shown by name.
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
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={WORDS.ratingOf(candidate.display_name)}
      style={styles.stars}
    >
      {STEPS.map((step) => (
        <IconButton
          key={step}
          size="base"
          symbol="starred"
          tone={value !== null && step <= value ? "on" : "plain"}
          label={WORDS.rateStep(step, RUSH_RATING_MAX)}
          onPress={() =>
            rate.mutate(
              { candidateId: candidate.id, rating: step },
              { onError: failed(WORDS.failed.rating) },
            )
          }
        />
      ))}
    </View>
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
    <View style={styles.inline}>
      {access.vote ? (
        candidate.viewer_has_voted ? (
          <Chip tone="on" label={WORDS.voted} />
        ) : writable ? (
          <Button
            size="base"
            symbol="thumbsUp"
            label={WORDS.vote}
            pending={vote.isPending}
            onPress={() =>
              vote.mutate(candidate.id, { onError: failed(WORDS.failed.vote) })
            }
          />
        ) : null
      ) : null}
      {count !== undefined ? (
        <Text style={styles.count}>{String(count)}</Text>
      ) : null}
    </View>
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
  const [adding, setAdding] = useState(false);
  const applied = rushAppliedTags(candidate.tag_ids, tags);
  const addable = tags.filter((tag) => !candidate.tag_ids.includes(tag.id));
  const change = (input: { add?: string; remove?: string }) =>
    setTags.change(
      { candidateId: candidate.id, ...input },
      { onError: failed(WORDS.failed.tags) },
    );
  if (applied.length === 0 && !canTag) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.tags} />
      <View style={styles.chips}>
        {applied.map((tag) => (
          <Chip
            key={tag.id}
            label={tag.label}
            onRemove={canTag ? () => change({ remove: tag.id }) : undefined}
            removeLabel={canTag ? `Remove ${tag.label}` : undefined}
          />
        ))}
        {canTag && (addable.length > 0 || canCreate) ? (
          <Button
            size="base"
            symbol="plus"
            label={WORDS.addTag}
            accessibilityLabel={`${WORDS.addTag} a tag to ${candidate.display_name}`}
            onPress={() => setAdding(true)}
          />
        ) : null}
        {canTag && tags.length === 0 && !canCreate ? (
          <Text style={styles.muted}>{WORDS.noTags}</Text>
        ) : null}
      </View>
      {adding ? (
        <TagSheet
          name={candidate.display_name}
          addable={addable}
          all={tags}
          canCreate={canCreate}
          onAdd={(id) => change({ add: id })}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </View>
  );
}

function TagSheet({
  name,
  addable,
  all,
  canCreate,
  onAdd,
  onClose,
}: {
  name: string;
  addable: readonly RushTag[];
  all: readonly RushTag[];
  canCreate: boolean;
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  const create = useCreateRushTag();
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const shown = typed
    ? addable.filter((tag) => matchesWordStarts(tag.label, typed))
    : addable;
  const exists = all.some(
    (tag) => tag.label.toLowerCase() === typed.toLowerCase(),
  );
  return (
    <Sheet open onClose={onClose} title={WORDS.tags} label={`${WORDS.tags}, ${name}`}>
      <View style={styles.search}>
        <SearchField
          size="base"
          value={query}
          onChange={setQuery}
          placeholder={WORDS.findTag}
        />
      </View>
      {shown.map((tag) => (
        <Row
          key={tag.id}
          size="compact"
          title={tag.label}
          onOpen={() => {
            onAdd(tag.id);
            onClose();
          }}
        />
      ))}
      {canCreate && typed && !exists ? (
        <Row
          size="compact"
          title={WORDS.createTag(typed)}
          onOpen={() => {
            if (create.isPending) return;
            create.mutate(typed, {
              onSuccess: (tag) => onAdd(tag.id),
              onError: failed(WORDS.failed.createTag),
              onSettled: onClose,
            });
          }}
        />
      ) : null}
    </Sheet>
  );
}

/**
 * What a prospect gave on the chapter's sign-up form (`rush:view`), only
 * for one their own form created, in the board's order: class, their
 * answers, who referred them, then how to reach them.
 */
function SignUpForm({ candidateId }: { candidateId: string }) {
  const form = useCandidateForm(candidateId);
  const open = (address: string) =>
    void Linking.openURL(address).catch(() => undefined);
  let body: ReactNode;
  if (form.isPending) {
    body = (
      <Skeleton label={WORDS.fromForm}>
        <SkeletonLine width="long" />
        <SkeletonLine width="medium" />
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
      <View style={styles.rows}>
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
            <LinkButton
              label={submission.phone}
              onPress={() => open(`tel:${submission.phone}`)}
            />
          </PropertyRow>
        ) : null}
        <PropertyRow label={WORDS.email}>
          <LinkButton
            label={submission.email}
            onPress={() => open(`mailto:${submission.email}`)}
          />
        </PropertyRow>
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.fromForm} />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[5],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[4],
  },
  rows: { gap: space[1] },
  section: { gap: space[1] },
  property: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    minHeight: size.controlSmall,
  },
  propertyLabel: {
    ...text("meta"),
    width: "33%",
    paddingTop: space[1.5],
    color: color.textMuted,
  },
  propertyValue: {
    flex: 1,
    alignSelf: "center",
    justifyContent: "center",
    gap: space[1],
  },
  value: { ...text("label"), color: color.text },
  valueMuted: { color: color.textMuted },
  problem: { ...text("meta"), color: color.bad },
  inline: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  stars: { flexDirection: "row", alignItems: "center" },
  count: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
  muted: { ...text("meta"), color: color.textMuted },
  search: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});
