import { useState } from "react";
import {
  RUSH_MOVE_WORDS,
  useRushMoveRequest,
  type RushManualClosedReason,
  type RushMoveAsking,
  type RushStage,
} from "@repo/hooks";
import {
  RUSH_CLOSED_REASON_LABELS,
  RUSH_MANUAL_CLOSED_REASONS,
} from "@repo/validation";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { failed } from "./failed";

const REASON_OPTIONS = RUSH_MANUAL_CLOSED_REASONS.map((reason) => ({
  value: reason,
  label: RUSH_CLOSED_REASON_LABELS[reason],
}));

/**
 * A screen's moves (`useRushMoveRequest`), one way on the list and the
 * prospect: a refused move says so in a toast (`failed`), and a move to
 * Closed asks `MoveQuestion` first.
 */
export function useRecruitmentMover() {
  return useRushMoveRequest<RushStage>({
    onError: (candidate, error) =>
      failed(RUSH_MOVE_WORDS.failed(candidate.display_name))(error),
  });
}

/** The closed-reason question for a screen's mover, keyed so each opens empty. */
export function MoveQuestion({
  mover,
}: {
  mover: ReturnType<typeof useRecruitmentMover>;
}) {
  return (
    <ClosedReasonSheet
      key={
        mover.asking
          ? `${mover.asking.candidate.id}:${mover.asking.stages[0]?.key}`
          : "none"
      }
      asking={mover.asking}
      onCancel={mover.cancel}
      onConfirm={mover.confirm}
    />
  );
}

/**
 * The question a move to Closed asks (`useRushMoveRequest`), web's
 * `ClosedReasonDialog` as a sheet: why, and first which Closed stage when
 * the move could land in more than one. On the phone a pick is the commit
 * (rulebook § 4), so the reason's pick sends the move; closing the sheet
 * leaves the prospect where they were, as web's Cancel does.
 *
 * Keyed by its question by the caller, so a new one opens on no answer.
 */
export function ClosedReasonSheet({
  asking,
  onCancel,
  onConfirm,
}: {
  asking: RushMoveAsking | null;
  onCancel: () => void;
  onConfirm: (stage: string, reason: RushManualClosedReason) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const stages = asking?.stages ?? [];
  const asksStage = stages.length > 1;
  const stage = asksStage ? picked : (stages[0]?.key ?? null);
  return (
    <Sheet
      track="move-sheet: pick stage"
      scrolls={false}
      edge="flush"
      open={asking !== null}
      onClose={onCancel}
      title={
        stage === null
          ? RUSH_MOVE_WORDS.pickStage
          : RUSH_MOVE_WORDS.question(asking?.candidate.display_name ?? null)
      }
    >
      {stage === null ? (
        <PickerList
          value={picked}
          options={stages.map((option) => ({
            value: option.key,
            label: option.label,
          }))}
          onPick={setPicked}
        />
      ) : (
        <PickerList<RushManualClosedReason>
          value={null}
          options={REASON_OPTIONS}
          onPick={(reason) => onConfirm(stage, reason)}
        />
      )}
    </Sheet>
  );
}
