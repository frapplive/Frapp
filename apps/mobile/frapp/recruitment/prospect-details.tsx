import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  useMemberDisplayNames,
  type RushPipelineCandidate,
  type RushTag,
} from "@repo/hooks";
import { useCandidateForm } from "@repo/hooks/use-interest-form";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  RUSH_RATING_STEPS,
  rushProspectSideRows,
  rushSignUpRows,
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
import { color, size, space, text } from "@repo/theme/phone";
import { Fact } from "@repo/ui/phone/fact";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Chip } from "@repo/ui/phone/chip";
import { Face } from "@repo/ui/phone/face";
import { FactRow } from "../ui/fact-row";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { SearchField } from "@repo/ui/phone/field";
import { Picker, type PickerOption } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Sheet } from "@repo/ui/phone/sheet";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { failed } from "./failed";

/**
 * Their details, at the foot of their page: whose they are, what you rate
 * them, their tags, and what they gave on the sign-up form. Each is changed in
 * place and saved at once; a control shows only to a role that may use it
 * (`rushPipelineAccess`), and only while a paid write is open (`writable`),
 * else its row reads its value.
 */
export function ProspectDetails(props: RushProspectSideProps) {
  const { candidate, access, writable } = props;
  const view = rushProspectSideRows(props);
  return (
    <>
      <View style={styles.section}>
        <SectionHeader title={WORDS.details} />
        <Group>
          <Fact label={WORDS.owner} control={<OwnerValue {...view.owner} />} />
          {access.rate ? (
            <Fact
              label={WORDS.yourRating}
              control={<YourRating candidate={candidate} writable={writable} />}
            />
          ) : null}
        </Group>
      </View>
      <Tags {...view.tags} />
      <SignUpForm candidate={candidate} canAnswer={view.canAnswerReferrer} />
    </>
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

/**
 * The owner (`useRushProspectOwner`): `rush:manage` picks any member or
 * nobody; `rush:add` claims an unowned prospect or lets go of their own.
 */
function OwnerValue(props: RushProspectOwnerProps) {
  const { candidate } = props;
  const owner = useRushProspectOwner(props);
  useFailureToast(owner.failure, {
    track: "Prospect: owner failed",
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
        size="small"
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
      <View style={styles.beside}>
        {candidate.owner_id ? (
          <View style={styles.beside}>
            {faceOf(candidate.owner_id, candidate.owner_name ?? "")}
            <Value>{owner.ownerWord}</Value>
          </View>
        ) : (
          <Value muted>{WORDS.noOwner}</Value>
        )}
        {only ? (
          <Button
            track="Prospect: only word"
            size="small"
            label={owner.onlyWord}
            pending={owner.pending}
            onPress={() => owner.save(only)}
          />
        ) : null}
      </View>
    );
  }
  return control;
}

/**
 * The viewer's own stars (`useRushProspectRating`): each star is its own
 * button named for what it sets.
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
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={WORDS.ratingOf(candidate.display_name)}
      style={styles.stars}
    >
      {RUSH_RATING_STEPS.map((step) => {
        const given = value !== null && step <= value;
        return (
          <IconButton
            track="Prospect: rate step"
            key={step}
            size="small"
            // Filled only up to the rating: five solid stars read as a five.
            symbol={given ? "starred" : "star"}
            tone={given ? "on" : "plain"}
            label={WORDS.rateStep(step, RUSH_RATING_MAX)}
            onPress={() => rate(step)}
          />
        );
      })}
    </View>
  );
}

/**
 * The prospect's tags (`useRushProspectTags`). Add opens the chapter's other
 * tags with a search line; a role that manages recruitment can also create one
 * there.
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
            size="small"
            symbol="plus"
            label={WORDS.addTag}
            says={`${WORDS.addTag} a tag to ${candidate.display_name}`}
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
          value={search.query}
          onChange={search.setQuery}
          placeholder={WORDS.findTag}
        />
      </View>
      {search.note ? <EmptyLine line={search.note} /> : null}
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
  const open = (address: string) =>
    void Linking.openURL(address).catch(failed(COULD_NOT_OPEN));
  let body: ReactNode;
  if (!form.data && candidate.origin !== "pnm") return null;
  if (form.isPending) {
    body = (
      <View style={styles.inset}>
        <Skeleton label={WORDS.fromForm}>
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" />
        </Skeleton>
      </View>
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
      <Group>
        {rushSignUpRows(form.data).map(
          ({ key, label, value, href, referrer }) =>
            href ? (
              <FactRow
                key={key}
                track="Prospect: reach them"
                label={label}
                value={value}
                link
                onPress={() => open(href)}
              />
            ) : (
              <Fact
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
      </Group>
    );
  }
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.fromForm} />
      {body}
    </View>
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
    <View style={styles.answered}>
      <View style={styles.referrer}>
        <Face
          size="small"
          name={member.name}
          src={faces.avatarFor(member.id)}
          tint={faces.avatarTintFor(member.id)}
        />
        <View style={styles.referrerName}>
          <Value>{member.name}</Value>
        </View>
        {confirmed ? (
          <StatusSymbol status="done" word={WORDS.referrerConfirmed} />
        ) : null}
        {canAnswer ? (
          <>
            {confirmed ? null : (
              <IconButton
                size="small"
                symbol="check"
                label={WORDS.confirmReferrer(member.name)}
                track="Prospect: confirm referrer"
                busy={answer.pending}
                onPress={answer.confirm}
              />
            )}
            <IconButton
              size="small"
              symbol="close"
              label={WORDS.notReferrer(member.name)}
              track="Prospect: not the referrer"
              busy={answer.pending}
              onPress={answer.drop}
            />
          </>
        ) : null}
      </View>
      {typed && !confirmed ? (
        <Text style={styles.typed}>{WORDS.typedReferrer(typed)}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[1.5] },
  inset: { paddingHorizontal: size.screenInset },
  answered: { flex: 1 },
  value: { ...text("body"), flexShrink: 1, color: color.text },
  valueMuted: { color: color.textMuted },
  referrer: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.controlSmall,
  },
  referrerName: { flexShrink: 1 },
  typed: { ...text("meta"), color: color.textMuted },
  beside: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  stars: { flexDirection: "row", alignItems: "center" },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  muted: { ...text("body"), color: color.textMuted },
  search: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});
