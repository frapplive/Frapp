"use client";

import {
  REPORT_REASON_CHOICES,
  useMessageReport,
  useOutsideReport,
  useReportForm,
  type ReportFormProps,
} from "@repo/hooks/moderation-forms";
import type { MetIn } from "@repo/hooks/shared-conversations-cache";
import {
  REPORT_DETAILS_LABEL,
  REPORT_FORM_PROMPT,
  REPORT_REASON_BLANK,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";
import { useReportMessage, useReportOutside } from "@repo/hooks";
import { REPORT_DETAILS_MAX_LENGTH } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextArea } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { errorToast, toast } from "@repo/ui/web/toast";

const TOASTS = { toast, errorToast };

/** Report a message (`useMessageReport`), the phone's `ReportSheet` as a dialog. */
export function ReportDialog(props: {
  /** The message being reported, or `null` while the dialog is shut. */
  messageId: string | null;
  onClose: () => void;
}) {
  const report = useReportMessage();
  const form = useMessageReport({ ...props, report, toasts: TOASTS });
  return <ReportForm track="Report message" {...form} />;
}

/** Report someone at another chapter to Frapp (`useOutsideReport`). */
export function ReportOutsideDialog(props: {
  /** What is being reported, or `null` while the dialog is shut. */
  of: MetIn | null;
  onClose: () => void;
  /** It went, which answers a request. */
  onSent?: () => void;
}) {
  const report = useReportOutside();
  const form = useOutsideReport({ ...props, report, toasts: TOASTS });
  return <ReportForm track={form.title} {...form} />;
}

/** The form itself, whatever is being reported and whoever reads it. */
export function ReportForm({
  open,
  title,
  line,
  track,
  pending,
  onSend,
  onClose,
}: ReportFormProps) {
  const form = useReportForm({ onSend, onClose });
  return (
    <Dialog
      track={track}
      open={open}
      onOpenChange={(next) => (next ? undefined : form.close())}
      changed={form.changed}
      busy={pending}
      title={title}
      line={line}
      actions={
        <>
          <DialogCancel disabled={pending} />
          <Button
            label={REPORT_SEND_LABEL}
            variant="main"
            unmet={form.unmet}
            pending={pending}
            onClick={form.send}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={REPORT_FORM_PROMPT}>
          <Picker
            value={form.reason}
            onChange={form.setReason}
            options={REPORT_REASON_CHOICES}
            label={REPORT_FORM_PROMPT}
            placeholder={REPORT_REASON_BLANK}
          />
        </Field>
        <Field label={REPORT_DETAILS_LABEL}>
          <TextArea
            value={form.details}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            onChange={(event) => form.setDetails(event.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  );
}
