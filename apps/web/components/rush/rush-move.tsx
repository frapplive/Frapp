"use client";

import { useId, useState } from "react";
import {
  RUSH_MOVE_WORDS,
  useRushMoveRequest,
  type RushManualClosedReason,
  type RushMoveAsking,
} from "@repo/hooks";
import {
  RUSH_CLOSED_REASON_LABELS,
  RUSH_MANUAL_CLOSED_REASONS,
} from "@repo/validation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toastFailure } from "@/lib/failure-toast";

type Asking = RushMoveAsking;

/**
 * Moving a prospect between stages, from a drag on the board, a card's Move
 * to menu or the panel's stage picker: one path, so all three ask the same
 * question. The rules are `useRushMoveRequest`'s (`@repo/hooks/rush-move`),
 * which the new tree's board reads too; this draws today's question.
 */
export function useRushMove() {
  const mover = useRushMoveRequest({
    onError: (candidate, error) =>
      toastFailure({
        title: RUSH_MOVE_WORDS.failed(candidate.display_name),
        error,
        fallback: "Retry in a moment.",
      }),
  });
  const { asking } = mover;

  const dialog = (
    <ClosedReasonDialog
      // A new question opens on no answer.
      key={asking ? `${asking.candidate.id}:${asking.stages[0]?.key}` : "none"}
      asking={asking}
      onCancel={mover.cancel}
      onConfirm={mover.confirm}
    />
  );

  return { request: mover.request, dialog };
}

/**
 * The question a move to Closed asks: why, and, when the move could land in
 * more than one Closed stage, which. A short question, so a centred dialog
 * (rulebook § 9), with the commit naming the thing it does.
 */
export function ClosedReasonDialog({
  asking,
  onCancel,
  onConfirm,
}: {
  asking: Asking | null;
  onCancel: () => void;
  onConfirm: (stage: string, reason: RushManualClosedReason) => void;
}) {
  const stageId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState<RushManualClosedReason | "">("");
  const [picked, setPicked] = useState("");
  const stages = asking?.stages ?? [];
  const asksStage = stages.length > 1;
  const stage = asksStage ? picked : (stages[0]?.key ?? "");
  const stageLabel = stages.find((s) => s.key === stage)?.label;
  const missing = !stage
    ? RUSH_MOVE_WORDS.pickStageFirst
    : !reason
      ? RUSH_MOVE_WORDS.pickReasonFirst
      : null;

  return (
    <Dialog
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent className="max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (stage && reason) onConfirm(stage, reason);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {RUSH_MOVE_WORDS.question(
                asking?.candidate.display_name ?? null,
              )}
            </DialogTitle>
          </DialogHeader>
          {asksStage ? (
            <div className="grid gap-1.5">
              <Label htmlFor={stageId}>{RUSH_MOVE_WORDS.stage}</Label>
              <Select value={picked} onValueChange={setPicked}>
                <SelectTrigger id={stageId} aria-label={RUSH_MOVE_WORDS.stage}>
                  <SelectValue placeholder={RUSH_MOVE_WORDS.pickStage} />
                </SelectTrigger>
                <SelectContent>
                  {stages.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor={reasonId}>{RUSH_MOVE_WORDS.reason}</Label>
            <Select
              value={reason}
              onValueChange={(next) =>
                setReason(next as RushManualClosedReason)
              }
            >
              <SelectTrigger id={reasonId} aria-label={RUSH_MOVE_WORDS.reason}>
                <SelectValue placeholder={RUSH_MOVE_WORDS.pickReason} />
              </SelectTrigger>
              <SelectContent>
                {RUSH_MANUAL_CLOSED_REASONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {RUSH_CLOSED_REASON_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={missing !== null}
              title={missing ?? undefined}
            >
              {RUSH_MOVE_WORDS.commit(stageLabel)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
