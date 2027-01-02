"use client";

import { RUSH_ADD_FAILED } from "@repo/hooks/rush-work";
import { errorCopy } from "@repo/hooks/error-copy";
import { useState } from "react";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { CONTROL_WORDS } from "@repo/validation";
import {
  RUSH_ADD_PROSPECT,
  RUSH_MOVE_WORDS,
  RUSH_PROSPECT_NAME_MAX,
  rushAddProspectProblem,
  useAddRushProspect,
  type RushManualClosedReason,
  type RushMoveAsking,
} from "@repo/hooks";
import {
  RUSH_CLOSED_REASON_LABELS,
  RUSH_MANUAL_CLOSED_REASONS,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { useRouter } from "@repo/ui/web/page-move";
import { Field, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { prospectAddress } from "../shell/pages";

/**
 * New prospect: one name, in a centred dialog, as a short question is, with
 * today's words. A name the chapter already has (409) is said under the field,
 * so the member can change it without starting over, and closing keeps what was
 * typed for the next open. Added, they open.
 */
export function AddProspectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const add = useAddRushProspect();
  const [name, setName] = useState("");
  const { error: problem, failure, say, clear } = useFieldFailure();
  const trimmed = name.trim();

  async function submit() {
    if (!trimmed || add.isPending) return;
    clear();
    try {
      const added = await add.mutateAsync(trimmed);
      setName("");
      onOpenChange(false);
      router.push(prospectAddress(added.id));
    } catch (error) {
      say(
        error,
        rushAddProspectProblem(error, trimmed) ??
          errorCopy(error, RUSH_ADD_FAILED),
        RUSH_ADD_FAILED,
      );
    }
  }
  useFailureToast(failure, {
    track: "dialogs: add prospect failed",
    retry: () => void submit(),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && add.isPending) return;
        clear();
        onOpenChange(next);
      }}
      title={RUSH_ADD_PROSPECT.title}
      actions={
        <Button
          label={RUSH_ADD_PROSPECT.commit}
          type="submit"
          form="recruitment-add-prospect"
          variant="main"
          pending={add.isPending}
          unmet={trimmed ? null : RUSH_ADD_PROSPECT.missing}
        />
      }
    >
      <form
        id="recruitment-add-prospect"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label={RUSH_ADD_PROSPECT.field} error={problem}>
          <TextField
            value={name}
            autoFocus
            maxLength={RUSH_PROSPECT_NAME_MAX}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              clear();
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}

const REASON_OPTIONS = RUSH_MANUAL_CLOSED_REASONS.map((reason) => ({
  value: reason,
  label: RUSH_CLOSED_REASON_LABELS[reason],
}));

/**
 * The question a move to Closed asks (`useRushMoveRequest`): why, and, when
 * the move could land in more than one Closed stage, which. Nothing is sent
 * until it is answered; Cancel leaves the prospect where they were.
 */
export function ClosedReasonDialog({
  asking,
  onCancel,
  onConfirm,
}: {
  asking: RushMoveAsking | null;
  onCancel: () => void;
  onConfirm: (stage: string, reason: RushManualClosedReason) => void;
}) {
  const [reason, setReason] = useState<RushManualClosedReason | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const stages = asking?.stages ?? [];
  const asksStage = stages.length > 1;
  const stage = asksStage ? picked : (stages[0]?.key ?? null);
  const stageLabel = stages.find((s) => s.key === stage)?.label;
  const unmet = !stage
    ? RUSH_MOVE_WORDS.pickStageFirst
    : !reason
      ? RUSH_MOVE_WORDS.pickReasonFirst
      : null;

  return (
    <Dialog
      track="dialogs: question"
      open={asking !== null}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={RUSH_MOVE_WORDS.question(asking?.candidate.display_name ?? null)}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={onCancel}
          />
          <Button
            label={RUSH_MOVE_WORDS.commit(stageLabel)}
            track="dialogs: commit"
            variant="main"
            unmet={unmet}
            onClick={() => {
              if (stage && reason) onConfirm(stage, reason);
            }}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        {asksStage ? (
          <Field label={RUSH_MOVE_WORDS.stage}>
            <Picker
              value={picked}
              onChange={setPicked}
              placeholder={RUSH_MOVE_WORDS.pickStage}
              options={stages.map((option) => ({
                value: option.key,
                label: option.label,
              }))}
            />
          </Field>
        ) : null}
        <Field label={RUSH_MOVE_WORDS.reason}>
          <Picker<RushManualClosedReason>
            value={reason}
            onChange={setReason}
            placeholder={RUSH_MOVE_WORDS.pickReason}
            options={REASON_OPTIONS}
          />
        </Field>
      </div>
    </Dialog>
  );
}
