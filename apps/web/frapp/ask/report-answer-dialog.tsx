"use client";

import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { useAiReportPolicy, useReportAi } from "@repo/hooks";
import {
  AI_REPORT_COPY,
  AI_REPORT_NOTE_MAX_LENGTH,
  AI_REPORT_REASONS,
  aiReportAttachedLine,
  type AiReportReason,
  type AiReportSubject,
} from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea } from "../ui/field";
import { Picker } from "../ui/picker";
import { toast } from "../ui/toast";

const REASONS = AI_REPORT_REASONS.map((reason) => ({
  value: reason,
  label: AI_REPORT_COPY.reasons[reason],
}));

/** What a failed report says, by the server's code. */
function failureLine(error: unknown): string {
  switch (codeOf(error)) {
    case "ai.report.too_old":
      return AI_REPORT_COPY.too_old;
    case "ai.report.receipt_invalid":
      return AI_REPORT_COPY.receipt_invalid;
    case "ai.report.not_found":
      return AI_REPORT_COPY.gone;
    default:
      return AI_REPORT_COPY.failed;
  }
}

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
   * What is reported, `askId` being its id: an Ask answer, or a suggested
   * task from minutes (3B7, #7289), which has no receipt and keeps no text.
   */
  subject?: Extract<AiReportSubject, "ask_answer" | "ai_suggestion">;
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
  const [failure, setFailure] = useState<string | null>(null);

  // Until the server has said whether it keeps text, Send waits, so nobody
  // confirms unseen; if that read fails, the line says the most a report
  // could keep. An answer with no receipt keeps none of its text.
  const serverKeeps = policy.data
    ? policy.data.keeps_text
    : policy.isError || policy.data === null
      ? true
      : null;
  // An answer's text exists only in its receipt; a suggestion's is the
  // server's own.
  const keepsText =
    serverKeeps === null
      ? null
      : serverKeeps && (subject !== "ask_answer" || !!receipt);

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
      setFailure(failureLine(error));
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? undefined : close())}
      title={AI_REPORT_COPY.titles[subject]}
      line={AI_REPORT_COPY.who_reads}
      actions={
        <>
          <Button variant="quiet" onClick={close}>
            {AI_REPORT_COPY.cancel}
          </Button>
          <Button
            variant="main"
            unmet={reason ? null : AI_REPORT_COPY.prompt}
            pending={report.isPending || keepsText === null}
            onClick={() => void send()}
          >
            {AI_REPORT_COPY.send}
          </Button>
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
          {keepsText === null
            ? null
            : aiReportAttachedLine(subject, keepsText)}
        </p>
        {failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {failure}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
