import { useState } from "react";
import {
  AI_REPORT_COPY,
  AI_REPORT_REASONS,
  aiReportAttachedLine,
  aiReportKeepsText,
  toastLine,
  type AiReportReason,
  type AiReportSubject,
} from "@repo/validation";
import { aiReportProblem, type useReportAi } from "./use-ai-report";
import {
  actionFailure,
  type ActionFailure,
  type SaysToasts,
} from "./use-failure-line";
import { useOneSend } from "./use-one-send";

/** What an AI report names, and what is done once it closes. */
export type AiReportFormProps = {
  /** The turn's, the summary's or the suggestion's id, which the report names. */
  askId: string;
  /**
   * What is reported, `askId` being its id: an Ask answer, the summary in
   * "While you were away" (#8298), or a suggested task from minutes (3B7,
   * #7289), which has no receipt.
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
};

/** The reasons, as a picker takes them. */
export const AI_REPORT_REASON_CHOICES = AI_REPORT_REASONS.map((reason) => ({
  value: reason,
  label: AI_REPORT_COPY.reasons[reason],
}));

/**
 * Report this, for something Frapp Intelligence wrote (#4315;
 * `spec/behavior/ai.md` § Stored AI text), on web's dialog and the phone's
 * sheet: why, a few words more, and before Send exactly what goes with it,
 * because this is the one place Frapp keeps AI text. It goes once however
 * fast Send is pressed. What went or failed after its page was left is still
 * said, and nothing opened since is closed.
 */
export function useAiReportForm({
  askId,
  subject = "ask_answer",
  receipt,
  initialReason = null,
  onClose,
  onReported,
  policy,
  report,
  toast,
  errorToast,
}: AiReportFormProps &
  Pick<SaysToasts, "toast" | "errorToast"> & {
    /** `useAiReportPolicy()`. */
    policy: Parameters<typeof aiReportKeepsText>[0];
    /** `useReportAi()`. */
    report: Pick<ReturnType<typeof useReportAi>, "mutateAsync">;
  }) {
  const [reason, setReason] = useState<AiReportReason | null>(initialReason);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const { pending, send } = useOneSend();

  // Until the server has said whether it keeps text, Send waits, so nobody
  // confirms unseen; if that read fails, the line says the most a report
  // could keep. An answer with no receipt keeps none of its text.
  const keepsText = aiReportKeepsText(policy, subject, receipt);

  return {
    title: AI_REPORT_COPY.titles[subject],
    reason,
    setReason,
    note,
    setNote,
    /** What goes with the report, or `null` until the server has said. */
    attached:
      keepsText === null ? null : aiReportAttachedLine(subject, keepsText),
    /** Closing would lose something. */
    changed: reason !== initialReason || note.trim() !== "",
    /** Why Send can't be pressed yet. */
    unmet: reason ? null : AI_REPORT_COPY.reasonNeeded,
    /** It is out, and closing would throw it away. */
    sending: pending,
    /** Send is greyed: it is out, or what goes with it isn't known yet. */
    waiting: pending || keepsText === null,
    failure,
    send: () => {
      if (!reason || keepsText === null) return;
      setFailure(null);
      void send(
        () =>
          report.mutateAsync({
            subject,
            subjectId: askId,
            reason,
            note,
            receipt,
          }),
        {
          done: (filed, open) => {
            toast({
              line: filed.already_reported
                ? toastLine(
                    AI_REPORT_COPY.already_title,
                    AI_REPORT_COPY.already_body,
                  )
                : toastLine(
                    AI_REPORT_COPY.sent_title,
                    AI_REPORT_COPY.sent_body,
                  ),
            });
            onReported();
            if (open) onClose();
          },
          failed: (error, open) => {
            const said = aiReportProblem(error, subject);
            if (open) setFailure(actionFailure(error, said));
            else errorToast({ line: said, track: "Report an answer: failed" });
          },
        },
      );
    },
  };
}
