"use client";

import { aiReportProblem } from "@repo/hooks/use-ai-report";
import { useState } from "react";
import { useAiReportPolicy, useReportAi } from "@repo/hooks";
import {
  AI_REPORT_COPY,
  AI_REPORT_NOTE_MAX_LENGTH,
  AI_REPORT_REASONS,
  aiReportAttachedLine,
  aiReportKeepsText,
  type AiReportReason,
  type AiReportSubject,
} from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "@repo/ui/web/failure-toast";
import { Field, TextArea } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { toast } from "@repo/ui/web/toast";

const REASONS = AI_REPORT_REASONS.map((reason) => ({
  value: reason,
  label: AI_REPORT_COPY.reasons[reason],
}));

/**
 * Report this, for an Ask answer (#4315; `spec/behavior/ai.md` § Stored AI
 * text), opened from the answer's "..." (R11Answer). Why, a few words more if
 * the member wants, and before Send exactly what goes with it, who reads it
 * and for how long, because this is the one place Frapp keeps AI text. It
 * can't be closed while the report is out: closing would throw it away.
 *
 * The phone and today's web draw the same from the same words
 * (`AI_REPORT_COPY`), and read the same policy for whether the answer's
 * text goes with it.
 */
export function ReportAnswerDialog({
  askId,
  subject = "ask_answer",
  receipt,
  initialReason = null,
  onClose,
  onReported,
}: {
  /** The turn's id, which the report names. */
  askId: string;
  /**
   * What is reported, `askId` being its id: an Ask answer, the summary in
   * "While you were away" (#8298), or a suggested task from minutes (3B7,
   * #7289), which has no receipt and keeps no text.
   */
  subject?: Extract<
    AiReportSubject,
    "ask_answer" | "chat_summary" | "ai_suggestion"
  >;
  /** The answer's `report_receipt`, as it came. */
  receipt: string | null;
  /** The reason a thumbs down already gave, so it isn't picked twice. */
  initialReason?: AiReportReason | null;
  /** Called once it closes, sent or not. Mounted while open. */
  onClose: () => void;
  onReported: () => void;
}) {
  const policy = useAiReportPolicy();
  const report = useReportAi();
  const [reason, setReason] = useState<AiReportReason | null>(initialReason);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  // Until the server has said whether it keeps text, Send waits, so nobody
  // confirms unseen; if that read fails, the line says the most a report
  // could keep. An answer with no receipt keeps none of its text.
  const keepsText = aiReportKeepsText(policy, subject, receipt);

  const close = () => {
    if (!report.isPending) onClose();
  };

  async function send() {
    if (!reason || keepsText === null || report.isPending) return;
    setFailure(null);
    try {
      const filed = await report.mutateAsync({
        subject,
        subjectId: askId,
        reason,
        note,
        receipt,
      });
      toast({
        line: filed.already_reported
          ? toastLine(AI_REPORT_COPY.already_title, AI_REPORT_COPY.already_body)
          : toastLine(AI_REPORT_COPY.sent_title, AI_REPORT_COPY.sent_body),
      });
      onReported();
      onClose();
    } catch (error) {
      setFailure(actionFailure(error, aiReportProblem(error, subject)));
    }
  }
  useFailureToast(failure, {
    track: "Report an answer: failed",
    retry: () => void send(),
  });

  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? undefined : close())}
      changed={reason !== initialReason || note.trim() !== ""}
      busy={report.isPending}
      title={AI_REPORT_COPY.titles[subject]}
      line={AI_REPORT_COPY.who_reads}
      actions={
        <>
          <DialogCancel
            disabled={report.isPending}
            label={AI_REPORT_COPY.cancel}
          />
          <Button
            label={AI_REPORT_COPY.send}
            variant="main"
            unmet={reason ? null : AI_REPORT_COPY.reasonNeeded}
            pending={report.isPending || keepsText === null}
            onClick={() => void send()}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={AI_REPORT_COPY.prompt}>
          <Picker
            value={reason}
            onChange={setReason}
            options={REASONS}
            label={AI_REPORT_COPY.prompt}
          />
        </Field>
        <Field label={AI_REPORT_COPY.note_label}>
          <TextArea
            value={note}
            maxLength={AI_REPORT_NOTE_MAX_LENGTH}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {/* What goes with it, said before Send. */}
        <p className="fr:m-0 fr:min-h-10 fr:text-meta fr:text-text-muted">
          {keepsText === null ? null : aiReportAttachedLine(subject, keepsText)}
        </p>
      </div>
    </Dialog>
  );
}
