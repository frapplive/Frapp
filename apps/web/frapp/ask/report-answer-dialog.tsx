"use client";

import { useAiReportPolicy, useReportAi } from "@repo/hooks";
import {
  AI_REPORT_REASON_CHOICES,
  useAiReportForm,
  type AiReportFormProps,
} from "@repo/hooks/use-ai-report-form";
import { AI_REPORT_COPY, AI_REPORT_NOTE_MAX_LENGTH } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextArea } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { errorToast, toast } from "@repo/ui/web/toast";

/**
 * Report this, for an Ask answer, the summary in "While you were away" or a
 * suggested task, opened from its "..." (R11Answer). Why, a few words more if
 * the member wants, and before Send exactly what goes with it
 * (`useAiReportForm`). The phone's is
 * `apps/mobile/frapp/ask/report-answer-sheet.tsx`.
 */
export function ReportAnswerDialog(props: AiReportFormProps) {
  const form = useAiReportForm({
    ...props,
    policy: useAiReportPolicy(),
    report: useReportAi(),
    toast,
    errorToast,
  });
  useFailureToast(form.failure, {
    track: "Report an answer: failed",
    retry: form.send,
  });

  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? undefined : props.onClose())}
      changed={form.changed}
      busy={form.sending}
      title={form.title}
      track={form.title}
      line={AI_REPORT_COPY.who_reads}
      actions={
        <>
          <DialogCancel disabled={form.sending} label={AI_REPORT_COPY.cancel} />
          <Button
            label={AI_REPORT_COPY.send}
            variant="main"
            unmet={form.unmet}
            pending={form.waiting}
            onClick={form.send}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={AI_REPORT_COPY.prompt}>
          <Picker
            value={form.reason}
            onChange={form.setReason}
            options={AI_REPORT_REASON_CHOICES}
            label={AI_REPORT_COPY.prompt}
          />
        </Field>
        <Field label={AI_REPORT_COPY.note_label}>
          <TextArea
            value={form.note}
            maxLength={AI_REPORT_NOTE_MAX_LENGTH}
            onChange={(event) => form.setNote(event.target.value)}
          />
        </Field>
        {/* What goes with it, said before Send. */}
        <p className="fr:m-0 fr:min-h-10 fr:text-meta fr:text-text-muted">
          {form.attached}
        </p>
      </div>
    </Dialog>
  );
}
