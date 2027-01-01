import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  EMPTY_RUSH_BOUNTY_DRAFT,
  rushBountyBody,
  rushBountyDraftOf,
  rushBountyDraftProblem,
  rushBountyFacts,
  rushBountySpoken,
  rushBountyStep,
  rushClaimState,
  rushOpenClaim,
  rushPoints,
  rushPointsUnit,
  rushProofProblem,
  useChangeRushBounty,
  useConfirmRushBounty,
  useEndRushBounty,
  useGiveBackRushBounty,
  usePostRushBounty,
  useRushBountyBoard,
  useSendBackRushBounty,
  useTakeRushBounty,
  useTurnInRushBounty,
  type RushBountyClaimRow,
  type RushBountyDraft,
  type RushBountyNotice,
  type RushPipelineCandidate,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  moreLabel,
  RUSH_BOUNTY_DETAILS_MAX,
  RUSH_BOUNTY_FORM_WORDS,
  RUSH_BOUNTY_PROOF_MAX,
  RUSH_BOUNTY_PROOF_WORDS,
  RUSH_BOUNTY_SEND_BACK_REASON_MAX,
  RUSH_BOUNTY_STATUS_WORDS,
  RUSH_BOUNTY_TITLE_MAX,
  RUSH_BOUNTY_WORDS,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { QuestBoard, QuestNotice } from "@repo/ui/phone/quest-board";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { DateField } from "@repo/ui/phone/date-field";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Field, TextArea, TextField } from "@repo/ui/phone/field";
import { Group } from "@repo/ui/phone/group";
import { MoreMenu } from "@repo/ui/phone/menu";
import { Picker } from "@repo/ui/phone/picker";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";
import { failed } from "./failed";

/**
 * The bounty board on the phone (#9507), web's `RecruitmentBounties` in one
 * column: what waits for a check (for a key holder), the board of notices,
 * the standings and the member's own quests. Posting opens from the screen's
 * bar, as a new prospect does.
 */
export function RecruitmentBounties({
  term,
  candidates,
  today,
  writable,
  hold,
  posting,
  onPostingChange,
}: {
  term: string;
  candidates: readonly RushPipelineCandidate[];
  today: string;
  writable: boolean;
  hold: string | null | undefined;
  posting: boolean;
  onPostingChange: (open: boolean) => void;
}) {
  const board = useRushBountyBoard();
  const take = useTakeRushBounty();
  const giveBack = useGiveBackRushBounty();
  const confirm = useConfirmRushBounty();
  const end = useEndRushBounty();
  const [turningIn, setTurningIn] = useState<RushBountyNotice | null>(null);
  const [editing, setEditing] = useState<RushBountyNotice | null>(null);
  const [sendingBack, setSendingBack] = useState<RushBountyClaimRow | null>(
    null,
  );
  const [ending, setEnding] = useState<RushBountyNotice | null>(null);
  const unit = rushPointsUnit(term);
  const data = board.data;

  if (!data) {
    return board.isError ? (
      <ErrorCard
        title={RUSH_BOUNTY_WORDS.cantLoad}
        error={board.error}
        retrying={board.isFetching}
        onRetry={() => void board.refetch()}
      />
    ) : (
      <SkeletonRecord label={RUSH_BOUNTY_WORDS.loading} />
    );
  }

  const open = data.bounties.filter((bounty) => bounty.open);
  const unmet = writable ? null : (hold ?? null);

  return (
    <View style={styles.body}>
      {data.can_run && data.to_check.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={RUSH_BOUNTY_WORDS.toCheck}
            count={data.to_check.length}
            countTone="warn"
          />
          {data.to_check.map((claim) => (
            <View key={claim.id} style={styles.check}>
              <Group>
                <Row
                  title={claim.member_name}
                  meta={[
                    claim.bounty_title,
                    claim.prospect_name,
                    claim.proof_note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={rushPoints(claim.points)}
                  wrap
                  track="bounties: claim to check"
                />
              </Group>
              {claim.can_decide ? (
                <View style={styles.actions}>
                  <Button
                    label={RUSH_BOUNTY_WORDS.confirm}
                    variant="main"
                    unmet={unmet}
                    pending={
                      confirm.isPending && confirm.variables === claim.id
                    }
                    onPress={() =>
                      confirm.mutate(claim.id, {
                        onError: failed(RUSH_BOUNTY_WORDS.confirm),
                      })
                    }
                  />
                  <Button
                    label={RUSH_BOUNTY_WORDS.sendBack}
                    unmet={unmet}
                    onPress={() => setSendingBack(claim)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <QuestBoard title={RUSH_BOUNTY_WORDS.board}>
        {open.length === 0 ? (
          <EmptyLine
            line={
              data.can_run
                ? RUSH_BOUNTY_WORDS.emptyRun
                : RUSH_BOUNTY_WORDS.empty
            }
          />
        ) : (
          open.map((bounty, index) => {
            const claim = rushOpenClaim(bounty, data.mine);
            const state =
              claim?.status === "sent_back" && claim.sent_back_reason
                ? RUSH_BOUNTY_PROOF_WORDS.sentBackBecause(
                    claim.sent_back_reason,
                  )
                : (rushClaimState(claim) ??
                  (bounty.mine > 0
                    ? RUSH_BOUNTY_WORDS.youDidIt(bounty.mine)
                    : null));
            const facts = rushBountyFacts(bounty, today);
            const step = rushBountyStep(bounty, claim);
            return (
              <QuestNotice
                key={bounty.id}
                wanted={RUSH_BOUNTY_WORDS.wanted}
                title={bounty.title}
                facts={
                  [bounty.details, facts].filter(Boolean).join(" · ") || null
                }
                points={rushPoints(bounty.points)}
                state={state}
                place={index}
                spoken={rushBountySpoken(bounty, unit, facts, state)}
              >
                {step === "take" ? (
                  <Button
                    label={RUSH_BOUNTY_WORDS.take}
                    variant="main"
                    unmet={unmet}
                    pending={take.isPending && take.variables === bounty.id}
                    onPress={() =>
                      take.mutate(bounty.id, {
                        onError: failed(RUSH_BOUNTY_WORDS.take),
                      })
                    }
                  />
                ) : step === "turnIn" ? (
                  <Button
                    label={RUSH_BOUNTY_WORDS.turnIn}
                    variant="main"
                    unmet={unmet}
                    onPress={() => setTurningIn(bounty)}
                  />
                ) : null}
                {claim && claim.status !== "turned_in" ? (
                  <Button
                    label={RUSH_BOUNTY_WORDS.giveBack}
                    unmet={unmet}
                    pending={
                      giveBack.isPending && giveBack.variables === claim.id
                    }
                    onPress={() =>
                      giveBack.mutate(claim.id, {
                        onError: failed(RUSH_BOUNTY_WORDS.giveBack),
                      })
                    }
                  />
                ) : null}
                {data.can_run && writable ? (
                  <MoreMenu
                    size="small"
                    label={moreLabel(bounty.title)}
                    track="bounties: more"
                    entries={[
                      {
                        label: RUSH_BOUNTY_WORDS.edit,
                        icon: "edit",
                        onSelect: () => setEditing(bounty),
                      },
                      {
                        label: RUSH_BOUNTY_WORDS.end,
                        icon: "delete",
                        danger: true,
                        onSelect: () => setEnding(bounty),
                      },
                    ]}
                  />
                ) : null}
              </QuestNotice>
            );
          })
        )}
      </QuestBoard>

      <View style={styles.section}>
        <SectionHeader
          title={RUSH_BOUNTY_WORDS.standings}
          count={`${rushPoints(data.earned)} ${unit}`}
        />
        {data.standings.length === 0 ? (
          <EmptyLine line={RUSH_BOUNTY_WORDS.noStandings} />
        ) : (
          <Group>
            {data.standings.map((row) => (
              <Row
                key={row.member_id}
                title={`${row.place}. ${row.display_name}`}
                value={rushPoints(row.earned)}
                track="bounties: standing"
              />
            ))}
          </Group>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader title={RUSH_BOUNTY_WORDS.mine} />
        {data.mine.length === 0 ? (
          <EmptyLine line={RUSH_BOUNTY_WORDS.noQuests} />
        ) : (
          <Group>
            {data.mine.map((claim) => (
              <Row
                key={claim.id}
                title={claim.bounty_title}
                meta={RUSH_BOUNTY_STATUS_WORDS[claim.status]}
                value={rushPoints(claim.points)}
                track="bounties: my quest"
              />
            ))}
          </Group>
        )}
      </View>

      {data.can_run ? (
        <PostBountySheet
          key={editing?.id ?? "new"}
          open={posting || editing !== null}
          editing={editing}
          onClose={() => {
            setEditing(null);
            onPostingChange(false);
          }}
        />
      ) : null}
      <TurnInSheet
        key={`turn-in:${turningIn?.id ?? "none"}`}
        bounty={turningIn}
        claim={turningIn ? rushOpenClaim(turningIn, data.mine) : null}
        candidates={candidates}
        onClose={() => setTurningIn(null)}
      />
      <Dialog
        open={ending !== null}
        track="bounties: take down"
        title={RUSH_BOUNTY_WORDS.endTitle}
        line={RUSH_BOUNTY_WORDS.endLine}
        onClose={() => {
          if (!end.isPending) setEnding(null);
        }}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => setEnding(null)}
            />
            <Button
              variant="danger"
              label={RUSH_BOUNTY_WORDS.end}
              pending={end.isPending}
              onPress={() =>
                ending &&
                end.mutate(ending.id, {
                  onSuccess: () => setEnding(null),
                  onError: failed(RUSH_BOUNTY_WORDS.end),
                })
              }
            />
          </>
        }
      />
      <SendBackSheet
        key={`send-back:${sendingBack?.id ?? "none"}`}
        claim={sendingBack}
        onClose={() => setSendingBack(null)}
      />
    </View>
  );
}

function PostBountySheet({
  open,
  editing,
  onClose,
}: {
  open: boolean;
  editing: RushBountyNotice | null;
  onClose: () => void;
}) {
  const post = usePostRushBounty();
  const change = useChangeRushBounty();
  const [draft, setDraft] = useState<RushBountyDraft>(
    editing ? rushBountyDraftOf(editing) : EMPTY_RUSH_BOUNTY_DRAFT,
  );
  const problem = rushBountyDraftProblem(draft);
  const pending = post.isPending || change.isPending;
  const set = (changes: Partial<RushBountyDraft>) =>
    setDraft((was) => ({ ...was, ...changes }));

  function submit() {
    if (problem || pending) return;
    const body = rushBountyBody(draft);
    const done = {
      onSuccess: () => {
        setDraft(EMPTY_RUSH_BOUNTY_DRAFT);
        onClose();
      },
    };
    if (editing) {
      change.mutate(
        {
          id: editing.id,
          body: {
            title: body.title,
            details: body.details,
            points: body.points,
            ends_on: body.ends_on,
          },
        },
        { ...done, onError: failed(RUSH_BOUNTY_FORM_WORDS.editTitle) },
      );
    } else {
      post.mutate(body, {
        ...done,
        onError: failed(RUSH_BOUNTY_FORM_WORDS.postTitle),
      });
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!pending) onClose();
      }}
      title={
        editing
          ? RUSH_BOUNTY_FORM_WORDS.editTitle
          : RUSH_BOUNTY_FORM_WORDS.postTitle
      }
      changed={draft.title.trim() !== (editing?.title ?? "")}
      commit={{
        label: editing
          ? RUSH_BOUNTY_FORM_WORDS.save
          : RUSH_BOUNTY_FORM_WORDS.post,
        pending,
        unmet: problem,
        onPress: submit,
      }}
    >
      <View style={styles.form}>
        <Field label={RUSH_BOUNTY_FORM_WORDS.title}>
          <TextField
            value={draft.title}
            autoFocus
            maxLength={RUSH_BOUNTY_TITLE_MAX}
            onChangeText={(title) => set({ title })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.details}>
          <TextArea
            value={draft.details}
            maxLength={RUSH_BOUNTY_DETAILS_MAX}
            onChangeText={(details) => set({ details })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.points}>
          <TextField
            value={draft.points}
            keyboardType="number-pad"
            onChangeText={(points) => set({ points })}
          />
        </Field>
        {editing ? null : (
          <>
            <Field label={RUSH_BOUNTY_FORM_WORDS.perMember}>
              <TextField
                value={draft.perMember}
                keyboardType="number-pad"
                placeholder={RUSH_BOUNTY_FORM_WORDS.everyTime}
                onChangeText={(perMember) => set({ perMember })}
              />
            </Field>
            <Field label={RUSH_BOUNTY_FORM_WORDS.seats}>
              <TextField
                value={draft.seats}
                keyboardType="number-pad"
                placeholder={RUSH_BOUNTY_FORM_WORDS.everyTime}
                onChangeText={(seats) => set({ seats })}
              />
            </Field>
            <Checkbox
              checked={draft.needsProspect}
              onCheckedChange={(needsProspect) => set({ needsProspect })}
            >
              {RUSH_BOUNTY_FORM_WORDS.needsProspect}
            </Checkbox>
          </>
        )}
        <Field label={RUSH_BOUNTY_FORM_WORDS.endsOn}>
          <DateField
            value={draft.endsOn || null}
            onChange={(endsOn) => set({ endsOn })}
          />
        </Field>
      </View>
    </Sheet>
  );
}

function TurnInSheet({
  bounty,
  claim,
  candidates,
  onClose,
}: {
  bounty: RushBountyNotice | null;
  claim: RushBountyClaimRow | null;
  candidates: readonly RushPipelineCandidate[];
  onClose: () => void;
}) {
  const turnIn = useTurnInRushBounty();
  const [proof, setProof] = useState(claim?.proof_note ?? "");
  const [prospect, setProspect] = useState<string | null>(
    claim?.prospect_id ?? null,
  );
  const problem = bounty
    ? rushProofProblem(proof, prospect, bounty.needs_prospect)
    : null;
  const options = candidates.map((candidate) => ({
    value: candidate.id,
    label: candidate.display_name,
  }));

  function submit() {
    if (!bounty || problem || turnIn.isPending) return;
    turnIn.mutate(
      {
        id: bounty.id,
        body: { proof_note: proof.trim(), candidate_id: prospect },
      },
      { onSuccess: onClose, onError: failed(RUSH_BOUNTY_WORDS.turnIn) },
    );
  }

  return (
    <Sheet
      open={bounty !== null}
      onClose={() => {
        if (!turnIn.isPending) onClose();
      }}
      title={RUSH_BOUNTY_PROOF_WORDS.turnInTitle}
      changed={proof.trim() !== (claim?.proof_note ?? "")}
      commit={{
        label: RUSH_BOUNTY_WORDS.turnIn,
        pending: turnIn.isPending,
        unmet: problem,
        onPress: submit,
      }}
    >
      <View style={styles.form}>
        <Field label={RUSH_BOUNTY_PROOF_WORDS.proof}>
          <TextArea
            value={proof}
            autoFocus
            maxLength={RUSH_BOUNTY_PROOF_MAX}
            onChangeText={setProof}
          />
        </Field>
        {options.length > 0 || bounty?.needs_prospect ? (
          <Field label={RUSH_BOUNTY_PROOF_WORDS.prospect}>
            <Picker
              value={prospect}
              onChange={setProspect}
              options={options}
              label={RUSH_BOUNTY_PROOF_WORDS.prospect}
              placeholder={RUSH_BOUNTY_PROOF_WORDS.pickProspect}
            />
          </Field>
        ) : null}
      </View>
    </Sheet>
  );
}

function SendBackSheet({
  claim,
  onClose,
}: {
  claim: RushBountyClaimRow | null;
  onClose: () => void;
}) {
  const sendBack = useSendBackRushBounty();
  const [reason, setReason] = useState("");
  const problem = reason.trim() ? null : RUSH_BOUNTY_PROOF_WORDS.missingReason;

  function submit() {
    if (!claim || problem || sendBack.isPending) return;
    sendBack.mutate(
      { claimId: claim.id, reason: reason.trim() },
      { onSuccess: onClose, onError: failed(RUSH_BOUNTY_WORDS.sendBack) },
    );
  }

  return (
    <Sheet
      open={claim !== null}
      onClose={() => {
        if (!sendBack.isPending) onClose();
      }}
      title={RUSH_BOUNTY_PROOF_WORDS.sendBackTitle}
      changed={reason.trim() !== ""}
      commit={{
        label: RUSH_BOUNTY_WORDS.sendBack,
        pending: sendBack.isPending,
        unmet: problem,
        onPress: submit,
      }}
    >
      <View style={styles.form}>
        <Field label={RUSH_BOUNTY_PROOF_WORDS.reason}>
          <TextArea
            value={reason}
            autoFocus
            maxLength={RUSH_BOUNTY_SEND_BACK_REASON_MAX}
            onChangeText={setReason}
          />
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[6] },
  section: { gap: space[2] },
  check: { gap: space[2] },
  actions: { flexDirection: "row", gap: space[2] },
  form: { gap: space[3] },
});
