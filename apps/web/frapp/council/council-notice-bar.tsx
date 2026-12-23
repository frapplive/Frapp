"use client";

import { useState } from "react";
import { useCouncil, useCurrentChapter } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  councilNoticeView,
  useAnswerCouncilReview,
} from "@repo/hooks/use-council-review";
import {
  can,
  COUNCIL_NOTICE_WORDS as WORDS,
  COUNCIL_REFERENCE_MAX,
} from "@repo/validation";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Glass } from "../ui/glass";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";

/**
 * Where the Frapp team's check of this council stands, over every one of
 * its pages (#8756): pending, asked for more with the way to answer, and
 * approved for a day. Stripe's and Shopify's bars over an account still
 * being checked are the same: the state, what happens next, and nothing
 * locked. No dismiss while it is pending, because it is still true.
 */
export function CouncilNoticeBar({ className }: { className: string }) {
  const { access } = useShellAccess();
  const isCouncil = access.kind === "council";
  const space = useCurrentChapter().data as { id?: string } | undefined;
  const { data: council } = useCouncil(space?.id, { enabled: isCouncil });
  const [answering, setAnswering] = useState(false);
  const notice = isCouncil
    ? councilNoticeView(
        council,
        can("council:chapters_manage", access.permissions ?? []),
      )
    : null;
  if (!notice) return null;
  const approved = notice.kind === "approved";
  return (
    <>
      <Glass
        role="region"
        aria-label={WORDS.label}
        className={cn(className, !approved && "fr:border-warn-edge")}
      >
        {approved ? (
          <S.done
            aria-hidden="true"
            className="fr:size-icon fr:shrink-0 fr:text-ok"
          />
        ) : (
          <S.waiting
            aria-hidden="true"
            className="fr:size-icon fr:shrink-0 fr:text-warn"
          />
        )}
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label">
          <span className="fr:font-semibold fr:text-text">{notice.title}</span>
          {notice.line ? (
            <span className="fr:text-text-muted"> {notice.line}</span>
          ) : null}
        </p>
        {notice.answers ? (
          <Button
            size="small"
            variant="main"
            onClick={() => setAnswering(true)}
          >
            {WORDS.answer}
          </Button>
        ) : null}
      </Glass>
      <Dialog
        track="council-notice-bar: send details"
        open={answering}
        onOpenChange={setAnswering}
        title={WORDS.answer}
      >
        <AnswerForm onClose={() => setAnswering(false)} />
      </Dialog>
    </>
  );
}

function AnswerForm({ onClose }: { onClose: () => void }) {
  const [proof, setProof] = useState("");
  const send = useAnswerCouncilReview();
  const typed = proof.trim();
  useDialogChanged(typed !== "");
  useDialogBusy(send.isPending);
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!typed || send.isPending) return;
        send.mutate(typed, {
          onSuccess: () => {
            onClose();
            toast({ line: WORDS.sent, track: "council-notice-bar: sent" });
          },
          onError: (error) =>
            errorToast({
              line: failureLine(error, WORDS.sendFailed),
              track: "council-notice-bar: not sent",
            }),
        });
      }}
    >
      <Field label={WORDS.answerLabel}>
        <TextField
          value={proof}
          autoFocus
          autoComplete="off"
          maxLength={COUNCIL_REFERENCE_MAX}
          onChange={(event) => setProof(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <DialogCancel onClick={onClose} />
        <Button
          type="submit"
          variant="main"
          unmet={typed ? null : WORDS.needed}
          pending={send.isPending}
        >
          {WORDS.send}
        </Button>
      </div>
    </form>
  );
}
