"use client";

import { useState } from "react";
import {
  EMPTY_RUSH_BOUNTY_DRAFT,
  rushBoardNotices,
  rushBountyBody,
  rushBountyChangeBody,
  rushBountyDraftChanged,
  rushBountyDraftOf,
  rushBountyDraftProblem,
  rushBountyFacts,
  rushBountySpoken,
  rushBountyStep,
  rushCanGiveBack,
  rushCheckLine,
  rushNoticeFacts,
  rushNoticeState,
  rushOpenClaim,
  rushPoints,
  rushPointsUnit,
  rushProofProblem,
  rushProspectOptions,
  rushQuestGroups,
  rushReasonProblem,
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
import { QuestBoard, QuestNotice } from "@repo/ui/web/quest-board";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { MoreMenu } from "@repo/ui/web/menu";
import { Picker } from "@repo/ui/web/picker";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { failed } from "./failed";

/**
 * The bounty board (#9507, `spec/behavior/rush.md` § Bounties): this season's
 * bounties pinned to a tavern's board, and beside it what waits for a check
 * (for a key holder), the standings and the viewer's own quests by where
 * they stand. The phone draws the same parts in one column
 * (`apps/mobile/frapp/recruitment/bounties.tsx`); what each part says is
 * worked out once, in `@repo/hooks` (`rush-bounty-board.ts`).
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
  /** The chapter's word for recruitment. */
  term: string;
  /** The prospects a turn-in can name. */
  candidates: readonly RushPipelineCandidate[];
  today: string;
  /** Writes are open: not read-only, not held. */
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

  const notices = rushBoardNotices(data);
  const unmet = writable ? null : (hold ?? null);
  const waiting = data.to_check.filter((claim) => claim.can_decide).length;

  return (
    <div className="fr:flex fr:flex-row fr:items-start fr:gap-6 fr:pb-6 fr:max-narrow:flex-col fr:max-narrow:items-stretch">
      <div className="fr:min-w-0 fr:flex-1">
        <QuestBoard title={RUSH_BOUNTY_WORDS.board}>
          {notices.length === 0 ? (
            <EmptyLine
              line={
                data.can_run
                  ? RUSH_BOUNTY_WORDS.emptyRun
                  : RUSH_BOUNTY_WORDS.empty
              }
            />
          ) : (
            notices.map((bounty, index) => {
              const claim = rushOpenClaim(bounty, data.mine);
              const state = rushNoticeState(bounty, claim);
              const step = rushBountyStep(bounty, claim);
              return (
                <QuestNotice
                  key={bounty.id}
                  wanted={RUSH_BOUNTY_WORDS.wanted}
                  title={bounty.title}
                  facts={rushNoticeFacts(bounty, today)}
                  points={rushPoints(bounty.points)}
                  state={state}
                  place={index}
                  spoken={rushBountySpoken(
                    bounty,
                    unit,
                    rushBountyFacts(bounty, today),
                    state,
                  )}
                >
                  {step === "take" ? (
                    <Button
                      label={RUSH_BOUNTY_WORDS.take}
                      unmet={unmet}
                      pending={take.isPending && take.variables === bounty.id}
                      onClick={() =>
                        take.mutate(bounty.id, {
                          onError: failed(RUSH_BOUNTY_WORDS.take),
                        })
                      }
                    />
                  ) : step === "turnIn" ? (
                    <Button
                      label={RUSH_BOUNTY_WORDS.turnIn}
                      unmet={unmet}
                      onClick={() => setTurningIn(bounty)}
                    />
                  ) : null}
                  {rushCanGiveBack(claim) && claim ? (
                    <Button
                      label={RUSH_BOUNTY_WORDS.giveBack}
                      unmet={unmet}
                      pending={
                        giveBack.isPending && giveBack.variables === claim.id
                      }
                      onClick={() =>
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
                      entries={[
                        {
                          label: RUSH_BOUNTY_WORDS.edit,
                          icon: "edit",
                          movesFocus: true,
                          onSelect: () => setEditing(bounty),
                        },
                        ...(bounty.taken_down
                          ? []
                          : [
                              {
                                label: RUSH_BOUNTY_WORDS.end,
                                icon: "delete" as const,
                                danger: true,
                                movesFocus: true,
                                onSelect: () => setEnding(bounty),
                              },
                            ]),
                      ]}
                    />
                  ) : null}
                </QuestNotice>
              );
            })
          )}
        </QuestBoard>
      </div>

      <div className="fr:flex fr:w-sidebar fr:shrink-0 fr:flex-col fr:gap-5 fr:max-narrow:w-full">
        {data.can_run ? (
          <section className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader
              title={RUSH_BOUNTY_WORDS.toCheck}
              count={waiting || undefined}
              countTone={waiting ? "warn" : undefined}
            />
            {data.to_check.length === 0 ? (
              <EmptyLine line={RUSH_BOUNTY_WORDS.nothingToCheck} flush />
            ) : (
              data.to_check.map((claim) => (
                <div
                  key={claim.id}
                  className="fr:flex fr:flex-col fr:gap-1.5 fr:py-1"
                >
                  <Row
                    title={claim.member_name}
                    meta={rushCheckLine(claim)}
                    value={rushPoints(claim.points)}
                    wrap
                    track="rush-bounty: claim to check"
                  />
                  {claim.can_decide ? (
                    <div className="fr:flex fr:gap-2">
                      <Button
                        label={RUSH_BOUNTY_WORDS.confirm}
                        unmet={unmet}
                        pending={
                          confirm.isPending && confirm.variables === claim.id
                        }
                        onClick={() =>
                          confirm.mutate(claim.id, {
                            onError: failed(RUSH_BOUNTY_WORDS.confirm),
                          })
                        }
                      />
                      <Button
                        label={RUSH_BOUNTY_WORDS.sendBack}
                        unmet={unmet}
                        onClick={() => setSendingBack(claim)}
                      />
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </section>
        ) : null}

        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader
            title={RUSH_BOUNTY_WORDS.standings}
            count={`${rushPoints(data.earned)} ${unit}`}
          />
          {data.standings.length === 0 ? (
            <EmptyLine line={RUSH_BOUNTY_WORDS.noStandings} flush />
          ) : (
            data.standings.map((row) => (
              <Row
                key={row.member_id}
                title={`${row.place}. ${row.display_name}`}
                value={rushPoints(row.earned)}
                track="rush-bounty: standing"
              />
            ))
          )}
        </section>

        {data.mine.length === 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader title={RUSH_BOUNTY_WORDS.mine} />
            <EmptyLine line={RUSH_BOUNTY_WORDS.noQuests} flush />
          </section>
        ) : (
          rushQuestGroups(data.mine).map((group) => (
            <section key={group.title} className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader title={group.title} count={group.claims.length} />
              {group.claims.map((claim) => (
                <Row
                  key={claim.id}
                  title={claim.bounty_title}
                  meta={
                    claim.status === "sent_back"
                      ? (claim.sent_back_reason ??
                        RUSH_BOUNTY_STATUS_WORDS.sent_back)
                      : undefined
                  }
                  value={rushPoints(claim.points)}
                  track="rush-bounty: my quest"
                />
              ))}
            </section>
          ))
        )}
      </div>

      {data.can_run && (posting || editing !== null) ? (
        <PostBountyDialog
          editing={editing}
          onClose={() => {
            setEditing(null);
            onPostingChange(false);
          }}
        />
      ) : null}
      {turningIn ? (
        <TurnInDialog
          bounty={turningIn}
          claim={rushOpenClaim(turningIn, data.mine)}
          candidates={candidates}
          onClose={() => setTurningIn(null)}
        />
      ) : null}
      {sendingBack ? (
        <SendBackDialog
          claim={sendingBack}
          onClose={() => setSendingBack(null)}
        />
      ) : null}
      <Dialog
        track="rush-bounty: take down"
        open={ending !== null}
        onOpenChange={(next) => {
          if (!next && !end.isPending) setEnding(null);
        }}
        title={RUSH_BOUNTY_WORDS.endTitle}
        line={RUSH_BOUNTY_WORDS.endLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              disabled={end.isPending}
              onClick={() => setEnding(null)}
            />
            <Button
              label={RUSH_BOUNTY_WORDS.end}
              variant="danger"
              pending={end.isPending}
              onClick={() =>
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
    </div>
  );
}

/**
 * Post a bounty, or change one. Mounted only while open, so each opening
 * starts from the bounty, or from nothing.
 */
function PostBountyDialog({
  editing,
  onClose,
}: {
  editing: RushBountyNotice | null;
  onClose: () => void;
}) {
  const post = usePostRushBounty();
  const change = useChangeRushBounty();
  const [from] = useState<RushBountyDraft>(() =>
    editing ? rushBountyDraftOf(editing) : EMPTY_RUSH_BOUNTY_DRAFT,
  );
  const [draft, setDraft] = useState<RushBountyDraft>(from);
  const problem = rushBountyDraftProblem(draft);
  const pending = post.isPending || change.isPending;
  const set = (changes: Partial<RushBountyDraft>) =>
    setDraft((was) => ({ ...was, ...changes }));

  function submit() {
    if (problem || pending) return;
    if (editing) {
      change.mutate(
        { id: editing.id, body: rushBountyChangeBody(draft) },
        {
          onSuccess: onClose,
          onError: failed(RUSH_BOUNTY_FORM_WORDS.editTitle),
        },
      );
    } else {
      post.mutate(rushBountyBody(draft), {
        onSuccess: onClose,
        onError: failed(RUSH_BOUNTY_FORM_WORDS.postTitle),
      });
    }
  }

  return (
    <Dialog
      track="rush-bounty: post or edit"
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={
        editing
          ? RUSH_BOUNTY_FORM_WORDS.editTitle
          : RUSH_BOUNTY_FORM_WORDS.postTitle
      }
      changed={rushBountyDraftChanged(draft, from)}
      busy={pending}
      actions={
        <Button
          label={
            editing ? RUSH_BOUNTY_FORM_WORDS.save : RUSH_BOUNTY_FORM_WORDS.post
          }
          type="submit"
          form="recruitment-post-bounty"
          variant="main"
          pending={pending}
          unmet={problem}
        />
      }
    >
      <form
        id="recruitment-post-bounty"
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={RUSH_BOUNTY_FORM_WORDS.title}>
          <TextField
            value={draft.title}
            autoFocus
            maxLength={RUSH_BOUNTY_TITLE_MAX}
            autoComplete="off"
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.details}>
          <TextArea
            value={draft.details}
            maxLength={RUSH_BOUNTY_DETAILS_MAX}
            onChange={(event) => set({ details: event.target.value })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.points}>
          <TextField
            value={draft.points}
            inputMode="numeric"
            onChange={(event) => set({ points: event.target.value })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.perMember}>
          <TextField
            value={draft.perMember}
            inputMode="numeric"
            placeholder={RUSH_BOUNTY_FORM_WORDS.everyTime}
            onChange={(event) => set({ perMember: event.target.value })}
          />
        </Field>
        <Field label={RUSH_BOUNTY_FORM_WORDS.seats}>
          <TextField
            value={draft.seats}
            inputMode="numeric"
            placeholder={RUSH_BOUNTY_FORM_WORDS.everyTime}
            onChange={(event) => set({ seats: event.target.value })}
          />
        </Field>
        <Checkbox
          checked={draft.needsProspect}
          onCheckedChange={(checked) => set({ needsProspect: checked })}
        >
          {RUSH_BOUNTY_FORM_WORDS.needsProspect}
        </Checkbox>
        <Field label={RUSH_BOUNTY_FORM_WORDS.endsOn}>
          <DateField
            value={draft.endsOn || null}
            onChange={(day) => set({ endsOn: day })}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** What the member did, and the prospect when the bounty asks for one. */
function TurnInDialog({
  bounty,
  claim,
  candidates,
  onClose,
}: {
  bounty: RushBountyNotice;
  claim: RushBountyClaimRow | null;
  candidates: readonly RushPipelineCandidate[];
  onClose: () => void;
}) {
  const turnIn = useTurnInRushBounty();
  const [proof, setProof] = useState(claim?.proof_note ?? "");
  const [prospect, setProspect] = useState<string | null>(
    claim?.prospect_id ?? null,
  );
  const problem = rushProofProblem(proof, prospect, bounty.needs_prospect);
  const options = rushProspectOptions(candidates);

  function submit() {
    if (problem || turnIn.isPending) return;
    turnIn.mutate(
      {
        id: bounty.id,
        body: { proof_note: proof.trim(), candidate_id: prospect },
      },
      { onSuccess: onClose, onError: failed(RUSH_BOUNTY_WORDS.turnIn) },
    );
  }

  return (
    <Dialog
      track="rush-bounty: turn in"
      open
      onOpenChange={(next) => {
        if (!next && !turnIn.isPending) onClose();
      }}
      title={RUSH_BOUNTY_PROOF_WORDS.turnInTitle}
      line={bounty.title}
      changed={
        proof.trim() !== (claim?.proof_note ?? "") ||
        prospect !== (claim?.prospect_id ?? null)
      }
      busy={turnIn.isPending}
      actions={
        <Button
          label={RUSH_BOUNTY_WORDS.turnIn}
          type="submit"
          form="recruitment-turn-in-bounty"
          variant="main"
          pending={turnIn.isPending}
          unmet={problem}
        />
      }
    >
      <form
        id="recruitment-turn-in-bounty"
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={RUSH_BOUNTY_PROOF_WORDS.proof}>
          <TextArea
            value={proof}
            autoFocus
            maxLength={RUSH_BOUNTY_PROOF_MAX}
            onChange={(event) => setProof(event.target.value)}
          />
        </Field>
        {options.length > 0 || bounty.needs_prospect ? (
          <Field label={RUSH_BOUNTY_PROOF_WORDS.prospect}>
            <Picker
              value={prospect}
              onChange={setProspect}
              options={options}
              placeholder={RUSH_BOUNTY_PROOF_WORDS.pickProspect}
            />
          </Field>
        ) : null}
      </form>
    </Dialog>
  );
}

/** Why a claim goes back. The member sees it on their notice. */
function SendBackDialog({
  claim,
  onClose,
}: {
  claim: RushBountyClaimRow;
  onClose: () => void;
}) {
  const sendBack = useSendBackRushBounty();
  const [reason, setReason] = useState("");
  const problem = rushReasonProblem(reason);

  function submit() {
    if (problem || sendBack.isPending) return;
    sendBack.mutate(
      { claimId: claim.id, reason: reason.trim() },
      { onSuccess: onClose, onError: failed(RUSH_BOUNTY_WORDS.sendBack) },
    );
  }

  return (
    <Dialog
      track="rush-bounty: send back"
      open
      onOpenChange={(next) => {
        if (!next && !sendBack.isPending) onClose();
      }}
      title={RUSH_BOUNTY_PROOF_WORDS.sendBackTitle}
      line={`${claim.member_name} · ${claim.bounty_title}`}
      changed={reason.trim() !== ""}
      busy={sendBack.isPending}
      actions={
        <Button
          label={RUSH_BOUNTY_WORDS.sendBack}
          type="submit"
          form="recruitment-send-back-bounty"
          variant="main"
          pending={sendBack.isPending}
          unmet={problem}
        />
      }
    >
      <form
        id="recruitment-send-back-bounty"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={RUSH_BOUNTY_PROOF_WORDS.reason}>
          <TextArea
            value={reason}
            autoFocus
            maxLength={RUSH_BOUNTY_SEND_BACK_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
