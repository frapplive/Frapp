import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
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
  type RushProspectOwnerProps,
  type RushProspectSideProps,
  type RushSignUpSubmission,
} from "@repo/hooks/rush-prospect-side";
import { RUSH_FOLLOW_UP_NOTE_MAX, RUSH_RATING_MAX } from "@repo/validation";
import { prospectPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { SearchField, TextField } from "../ui/field";
import { Picker, type PickerOption } from "../ui/picker";
import { Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { failed } from "./failed";

export type ProspectDetailsProps = RushProspectSideProps;

/**
 * A prospect's details in a sheet (#6457 step 3G8), web's side column
 * (`apps/web/frapp/recruitment/prospect-side.tsx`) on the phone, in its
 * order: the rows a recruiter works them by (Stage, Owner, Follow-up), what
 * the chapter thinks of them, their tags, and what they gave on the sign-up
 * form. Each row is changed in place and saved at once; a control shows
 * only to a role that may use it (`rushPipelineAccess`), and only while a
 * paid write is open (`writable`), else the row reads its value. What shows
 * and what each row writes is web's too (`@repo/hooks/rush-prospect-side`).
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
      track="prospect-details-sheet: title"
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

function ProspectDetails(props: ProspectDetailsProps) {
  const { candidate, stages, access, writable, onMove } = props;
  const view = rushProspectSideRows(props);
  const name = candidate.display_name;

  return (
    <View style={styles.body}>
      <View style={styles.rows}>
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
      </View>

      {view.thinks ? (
        <View style={styles.section}>
          <SectionHeader title={WORDS.thinks} />
          <View style={styles.rows}>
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
          </View>
        </View>
      ) : null}

      <Tags {...view.tags} />

      <SignUpForm
        candidate={candidate}
        stages={stages}
        access={access}
        writable={writable}
      />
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
 * The owner (`useRushProspectOwner`): `rush:manage` picks any member or
 * nobody; `rush:add` claims an unowned prospect or lets go of their own.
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
      <View style={styles.inline}>
        {candidate.owner_id ? (
          <View style={styles.inline}>
            {faceOf(candidate.owner_id, candidate.owner_name ?? "")}
            <Value>{owner.ownerWord}</Value>
          </View>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {only ? (
          <Button
            track="prospect-details-sheet: only word"
            size="base"
            label={owner.onlyWord}
            pending={owner.pending}
            onPress={() => owner.save(only)}
          />
        ) : null}
      </View>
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
 * The follow-up (`useRushProspectFollowUp`): what to do is saved on leaving
 * the field.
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
          max={followUp.max}
          onChange={followUp.saveDay}
        />
        {on ? (
          <IconButton
            size="base"
            symbol="close"
            label={WORDS.clearFollowUp}
            onPress={followUp.clear}
          />
        ) : stale ? (
          <StatusSymbol status="waiting" word={RUSH_NEEDS_FOLLOW_UP} />
        ) : null}
      </View>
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
      accessibilityLabel={WORDS.whatToDo}
      placeholder={WORDS.whatToDo}
      value={note.typed}
      maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
      autoComplete="off"
      returnKeyType="done"
      onChangeText={note.setTyped}
      onBlur={note.commit}
      onSubmitEditing={note.commit}
    />
  );
}

/**
 * The viewer's own stars (`useRushProspectRating`): each star is its own
 * button named for what it sets.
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
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={WORDS.ratingOf(candidate.display_name)}
      style={styles.stars}
    >
      {RUSH_RATING_STEPS.map((step) => (
        <IconButton
          track="prospect-details-sheet: rate step"
          key={step}
          size="base"
          symbol="starred"
          tone={value !== null && step <= value ? "on" : "plain"}
          label={WORDS.rateStep(step, RUSH_RATING_MAX)}
          onPress={() => rate(step)}
        />
      ))}
    </View>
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
    <View style={styles.inline}>
      {access.vote ? (
        candidate.viewer_has_voted ? (
          <Chip tone="on" label={WORDS.voted} />
        ) : writable ? (
          <Button
            size="base"
            symbol="thumbsUp"
            label={WORDS.vote}
            pending={pending}
            onPress={vote}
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
 * The prospect's tags (`useRushProspectTags`). Add opens the chapter's other tags with a search line; a role that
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
  const [adding, setAdding] = useState(false);
  const { applied, addable, add, remove, ...shows } = useRushProspectTags(
    candidate,
    tags,
    failed,
    { canTag, canCreate },
  );
  if (shows.hidden) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.tags} />
      <View style={styles.chips}>
        {applied.map((tag) => (
          <Chip
            key={tag.id}
            label={tag.label}
            onRemove={canTag ? () => remove(tag.id) : undefined}
            removeLabel={canTag ? `Remove ${tag.label}` : undefined}
          />
        ))}
        {shows.canAdd ? (
          <Button
            size="base"
            symbol="plus"
            label={WORDS.addTag}
            accessibilityLabel={`${WORDS.addTag} a tag to ${candidate.display_name}`}
            onPress={() => setAdding(true)}
          />
        ) : null}
        {shows.noTags ? <Text style={styles.muted}>{WORDS.noTags}</Text> : null}
      </View>
      {adding ? (
        <TagSheet
          name={candidate.display_name}
          addable={addable}
          all={tags}
          canCreate={canCreate}
          onAdd={add}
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
  const search = useRushTagSearch({
    addable,
    all,
    canCreate,
    onAdd,
    onDone: onClose,
    failed,
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.tags}
      label={`${WORDS.tags}, ${name}`}
      // The tag rows reach the sheet's sides; the search line keeps the edge.
      edge="flush"
    >
      <View style={styles.search}>
        <SearchField
          size="base"
          value={search.query}
          onChange={search.setQuery}
          placeholder={WORDS.findTag}
        />
      </View>
      {search.shown.map((tag) => (
        <Row
          key={tag.id}
          size="compact"
          title={tag.label}
          onOpen={() => search.pick(tag.id)}
        />
      ))}
      {search.offerCreate ? (
        <Row
          size="compact"
          title={WORDS.createTag(search.typed)}
          onOpen={search.create}
        />
      ) : null}
    </Sheet>
  );
}

/** A phone or email the device has no app to open (an iPad's tel:). */
const COULD_NOT_OPEN = "Couldn't open that";

/**
 * What a prospect gave on the chapter's sign-up form (`rush:view`), in the
 * board's order: class, their answers, who referred them, then how to reach
 * them. A form prospect's own, or a hand-added one's once a form prospect
 * was linked to them; a hand-added one with none draws nothing, not while
 * loading and not on a failed read. Above the rows, the ask whether a
 * hand-added namesake is the same person; the referrer row carries its own
 * Confirm and Not them (`useRushSignUpAnswers`, web's the same).
 */
function SignUpForm({
  candidate,
  stages,
  access,
  writable,
}: {
  candidate: RushPipelineCandidate;
  stages: ProspectDetailsProps["stages"];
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
        <SkeletonLine width="long" />
        <SkeletonLine width="medium" />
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
    <View style={styles.section}>
      <SectionHeader title={WORDS.fromForm} />
      {body}
    </View>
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
  stages: ProspectDetailsProps["stages"];
  submission: RushSignUpSubmission;
  access: RushPipelineAccess;
  writable: boolean;
}) {
  const router = useRouter();
  const answers = useRushSignUpAnswers({
    candidate,
    stages,
    submission,
    access,
    writable,
    // The prospect on screen is gone: open the one that remains in its
    // place. Held by the write itself, so it runs even if the sheet closed.
    onLinked: (id) => router.replace(prospectPath(id)),
    failed,
  });
  const open = (address: string) =>
    void Linking.openURL(address).catch(failed(COULD_NOT_OPEN));
  const namesake = answers.namesake;
  return (
    <>
      {namesake ? (
        <View style={styles.ask}>
          <View>
            <Text style={styles.value}>{namesake.ask}</Text>
            {namesake.facts ? (
              <Text style={styles.muted}>{namesake.facts}</Text>
            ) : null}
          </View>
          <View style={styles.inline}>
            <Button
              variant="quiet"
              size="base"
              label={WORDS.samePerson}
              unmet={namesake.held}
              pending={answers.namesakePending}
              onPress={answers.askLink}
            />
            <Button
              variant="quiet"
              size="base"
              label={WORDS.notThem}
              accessibilityLabel={WORDS.notNamesake(namesake.name)}
              track="prospect-details-sheet: not namesake"
              pending={answers.namesakePending}
              onPress={answers.notNamesake}
            />
          </View>
          <Dialog
            open={answers.asking}
            onClose={answers.cancelLink}
            title={WORDS.linkQuestion}
            line={WORDS.linkLine(namesake.name)}
            track="prospect-details-sheet: link question"
            actions={
              <>
                <Button
                  size="base"
                  variant="quiet"
                  label={WORDS.cancel}
                  onPress={answers.cancelLink}
                />
                <Button
                  size="base"
                  variant="main"
                  label={WORDS.link}
                  pending={answers.namesakePending}
                  onPress={answers.link}
                />
              </>
            }
          />
        </View>
      ) : null}
      <View style={styles.rows}>
        {answers.rows.map((row) => {
          const href = row.href;
          return (
            <PropertyRow key={row.key} label={row.label}>
              {href ? (
                <LinkButton
                  track="prospect-details-sheet: row value"
                  label={row.value}
                  onPress={() => open(href)}
                />
              ) : (
                <View style={styles.inline}>
                  <Value>{row.value}</Value>
                  {row.confirmed ? (
                    <StatusSymbol
                      status="done"
                      word={WORDS.referrerConfirmed}
                    />
                  ) : null}
                </View>
              )}
              {row.typed ? <Value muted>{row.typed}</Value> : null}
              {row.confirm ? (
                <View style={styles.inline}>
                  <Button
                    variant="quiet"
                    size="base"
                    label={WORDS.confirm}
                    accessibilityLabel={WORDS.confirmReferrer(row.confirm.name)}
                    track="prospect-details-sheet: confirm referrer"
                    pending={answers.referrerPending}
                    onPress={answers.confirmReferrer}
                  />
                  <Button
                    variant="quiet"
                    size="base"
                    label={WORDS.notThem}
                    accessibilityLabel={WORDS.notReferrer(row.confirm.name)}
                    track="prospect-details-sheet: not referrer"
                    pending={answers.referrerPending}
                    onPress={answers.notReferrer}
                  />
                </View>
              ) : null}
            </PropertyRow>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[4] },
  rows: { gap: space[1] },
  section: { gap: space[1] },
  ask: { gap: space[2], paddingVertical: space[1] },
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
