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
import { ShellBar } from "../shell/shell-bar";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "@repo/ui/web/button";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";
import { errorToast, toast } from "@repo/ui/web/toast";

/**
 * Where the Frapp team's check of this council stands, over every one of
 * its pages (#8756): pending, asked for more with the way to answer, and
 * approved for a day. Stripe's and Shopify's bars over an account still
 * being checked are the same: the state, what happens next, and nothing
 * locked. No dismiss while it is pending, because it is still true.
 */
export function CouncilNoticeBar() {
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
      <ShellBar
        label={WORDS.label}
        symbol={approved ? "done" : "waiting"}
        tone={approved ? "ok" : "warn"}
        title={notice.title}
        line={notice.line}
        asks={
          notice.answers ? (
            <Button
              label={WORDS.answer}
              size="small"
              variant="main"
              onClick={() => setAnswering(true)}
            />
          ) : null
        }
      />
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
          label={WORDS.send}
          type="submit"
          variant="main"
          unmet={typed ? null : WORDS.needed}
          pending={send.isPending}
        />
      </div>
    </form>
  );
}
