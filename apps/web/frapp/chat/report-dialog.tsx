"use client";

import { messageReportProblem } from "@repo/hooks/moderation-forms";
import { useState } from "react";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_DETAILS_LABEL,
  REPORT_FORM_PROMPT,
  REPORT_FORM_TITLE,
  REPORT_REASON_BLANK,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_TITLE,
  reportSentBody,
} from "@repo/chat-core/report-copy";
import { useReportMessage } from "@repo/hooks";
import { REPORT_DETAILS_MAX_LENGTH } from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextArea } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { errorToast, toast } from "@repo/ui/web/toast";

export type ReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

const REASONS = REPORT_REASON_OPTIONS.map(({ reason, label }) => ({
  value: reason,
  label,
}));

/**
 * Report a message (#2257), with today's words and reasons: why, and a few
 * words more if the member wants. The chapter's officers read it, or Frapp for
 * a message between chapters, and the member reported is never told.
 */
export function ReportDialog({
  messageId,
  onClose,
}: {
  /** The message being reported, or `null` while the dialog is shut. */
  messageId: string | null;
  onClose: () => void;
}) {
  const report = useReportMessage();
  return (
    <ReportForm
      open={messageId !== null}
      title={REPORT_FORM_TITLE}
      track="Report message"
      pending={report.isPending}
      onClose={onClose}
      onSend={(reason, details, close) => {
        if (!messageId) return;
        report.mutate(
          { messageId, reason, details },
          {
            onSuccess: (result) => {
              toast({
                line: result.alreadyReported
                  ? toastLine(REPORT_ALREADY_TITLE, REPORT_ALREADY_BODY)
                  : toastLine(
                      REPORT_SENT_TITLE,
                      reportSentBody(result.report.to),
                    ),
                track: result.alreadyReported
                  ? "report-dialog: already reported"
                  : "report-dialog: sent",
              });
              close();
            },
            onError: (error) =>
              errorToast({
                line: messageReportProblem(error),
                track: "report-dialog: toast line",
              }),
          },
        );
      }}
    />
  );
}

/** The form itself, whatever is being reported and whoever reads it. */
export function ReportForm({
  open,
  title,
  track,
  pending,
  onSend,
  onClose,
}: {
  open: boolean;
  title: string;
  /** What it is recorded under when it opens and closes. */
  track: string;
  pending: boolean;
  /** `close` once it has gone: a failure keeps what was written. */
  onSend: (reason: ReportReason, details: string, close: () => void) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const close = () => {
    setReason(null);
    setDetails("");
    onClose();
  };
  return (
    <Dialog
      track={track}
      open={open}
      onOpenChange={(next) => (next ? undefined : close())}
      changed={reason !== null || details !== ""}
      busy={pending}
      title={title}
      actions={
        <>
          <DialogCancel />
          <Button
            label={REPORT_SEND_LABEL}
            variant="main"
            unmet={reason ? null : REPORT_REASON_NEEDED}
            pending={pending}
            onClick={() => {
              if (reason) onSend(reason, details, close);
            }}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={REPORT_FORM_PROMPT}>
          <Picker
            value={reason}
            onChange={setReason}
            options={REASONS}
            label={REPORT_FORM_PROMPT}
            placeholder={REPORT_REASON_BLANK}
          />
        </Field>
        <Field label={REPORT_DETAILS_LABEL}>
          <TextArea
            value={details}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            onChange={(event) => setDetails(event.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  );
}
