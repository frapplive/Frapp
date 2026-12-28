"use client";

import { useState } from "react";
import {
  CANCEL_PLAN_WORDS as WORDS,
  PLAN_BILLING_WORDS,
  usePlanChange,
  type usePlanBilling,
} from "@repo/hooks/plan-billing-settings";
import {
  OFFLINE_WORD,
  PLAN_CANCEL_COMMENT_MAX_LENGTH,
  PLAN_CANCEL_REASONS,
  type PlanCancelReason,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextArea } from "@repo/ui/web/field";
import { errorToast } from "@repo/ui/web/toast";
import { AnswerPills } from "@repo/ui/web/answer-pills";

/**
 * Canceling the plan (#8877), on one screen: when it ends, why if they want
 * to say, and one offer when the chapter has one. Canceling and taking the
 * offer are the same size and one press each, so the offer never stands
 * between an officer and the cancel (New York's and California's laws on
 * canceling ask for that).
 */
export function CancelPlanDialog({
  plan,
  onClose,
}: {
  plan: ReturnType<typeof usePlanBilling>;
  /** Mounted while open. */
  onClose: () => void;
}) {
  const change = usePlanChange();
  const [reason, setReason] = useState<PlanCancelReason>();
  const [comment, setComment] = useState("");
  const { ends, offer } = plan.cancel;
  const busy = change.pending !== null;
  const unmet = plan.isOffline ? OFFLINE_WORD : null;
  const typed =
    reason === "missing_something" ? comment.trim() || undefined : undefined;

  const make = async (what: Parameters<typeof change.make>[0]) => {
    if (busy) return;
    const line = await change.make(what);
    if (line) errorToast({ line, track: "cancel-plan-dialog: failed" });
    else onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      busy={busy}
      changed={typed !== undefined}
      // Which offer was shown, so the record says how often it is taken.
      track={offer ? `Cancel plan: ${offer.kind}` : "Cancel plan: no offer"}
      title={WORDS.title(plan.chapterName ?? "the chapter")}
      line={ends}
      actions={
        <>
          {offer ? null : (
            <DialogCancel disabled={busy} label={PLAN_BILLING_WORDS.keepPlan} />
          )}
          <Button
            label={PLAN_BILLING_WORDS.cancelPlan}
            unmet={unmet}
            pending={change.pending === "cancel"}
            onClick={() =>
              void make({
                change: "cancel",
                reason,
                comment: typed,
              })
            }
          />
          {offer ? (
            <Button
              label={offer.take}
              variant="main"
              track="cancel-plan-dialog: take offer"
              unmet={unmet}
              pending={change.pending === "take_offer"}
              onClick={() =>
                void make({
                  change: "take_offer",
                  offer: offer.kind,
                  while_canceling: true,
                  reason,
                  comment: typed,
                })
              }
            />
          ) : null}
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <div>
          <p className="fr:mx-0 fr:mt-0 fr:mb-2 fr:text-meta fr:text-text-muted">
            <span className="fr:font-semibold">{WORDS.reason}</span>{" "}
            {WORDS.optional}
          </p>
          <AnswerPills
            label={WORDS.reason}
            track="cancel-plan-dialog: reason"
            options={PLAN_CANCEL_REASONS.map((answer) => ({
              answer,
              label: WORDS.reasons[answer],
              picked: answer === reason,
            }))}
            onPick={setReason}
          />
        </div>
        {reason === "missing_something" ? (
          <Field label={WORDS.missing}>
            <TextArea
              autoFocus
              value={comment}
              maxLength={PLAN_CANCEL_COMMENT_MAX_LENGTH}
              onChange={(event) => setComment(event.target.value)}
            />
          </Field>
        ) : null}
        {offer ? (
          <div className="fr:rounded-group fr:border fr:border-accent-border fr:bg-accent-subtle-bg fr:px-control-inset fr:py-3">
            <p className="fr:m-0 fr:text-label fr:font-semibold">
              {offer.title}
            </p>
            <p className="fr:mx-0 fr:mt-0.5 fr:mb-0 fr:text-meta fr:text-text-muted">
              {offer.meta}
            </p>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
