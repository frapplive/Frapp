"use client";

import { useState } from "react";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_FAILED_TITLE,
  REPORT_FORM_PROMPT,
  REPORT_FORM_TITLE,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_BODY,
  REPORT_SENT_TITLE,
  reportFailureBody,
} from "@repo/chat-core/report-copy";
import { CHAT_REPORT_DETAILS_MAX_LENGTH, useReportMessage } from "@repo/hooks";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Field, TextArea } from "../ui/field";
import { Picker } from "../ui/picker";
import { errorToast, toast } from "../ui/toast";

type ChatReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

const REASONS = REPORT_REASON_OPTIONS.map(({ reason, label }) => ({
  value: reason,
  label,
}));

/**
 * Report a message (#2257), with today's words and reasons: why, and a few
 * words more if the member wants. It goes to the chapter's officers, and the
 * member reported is never told.
 */
export function ReportDialog({
  messageId,
  onClose,
}: {
  /** The message being reported, or `null` while the dialog is shut. */
  messageId: string | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ChatReportReason | null>(null);
  const [details, setDetails] = useState("");
  const report = useReportMessage();
  const close = () => {
    setReason(null);
    setDetails("");
    onClose();
  };
  const send = () => {
    if (!messageId || !reason) return;
    report.mutate(
      { messageId, reason, details },
      {
        onSuccess: (result) => {
          toast({
            line: result.alreadyReported
              ? toastLine(REPORT_ALREADY_TITLE, REPORT_ALREADY_BODY)
              : toastLine(REPORT_SENT_TITLE, REPORT_SENT_BODY),
          });
          close();
        },
        onError: (error) =>
          errorToast({
            line: toastLine(REPORT_FAILED_TITLE, reportFailureBody(error)),
            track: "report-dialog: toast line",
          }),
      },
    );
  };
  return (
    <Dialog
      open={messageId !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      changed={reason !== null || details !== ""}
      busy={report.isPending}
      title={REPORT_FORM_TITLE}
      actions={
        <>
          <DialogCancel />
          <Button
            variant="main"
            unmet={reason ? null : REPORT_REASON_NEEDED}
            pending={report.isPending}
            onClick={send}
          >
            {REPORT_SEND_LABEL}
          </Button>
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
          />
        </Field>
        <TextArea
          value={details}
          maxLength={CHAT_REPORT_DETAILS_MAX_LENGTH}
          onChange={(event) => setDetails(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
