import { aiReportProblem } from "@repo/hooks/use-ai-report";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
import { color, opacity, size, space, text } from "../theme";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";
import { Field, TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";

/**
 * Report this, for an Ask answer on the phone's new Ask page (3E5, #7366;
 * `spec/behavior/ai.md` § Stored AI text), opened from the answer's "...",
 * and for a line of "While you were away" (#8298), which reports the summary.
 * Web's `frapp/ask/report-answer-dialog.tsx` as a sheet, drawn as chat's
 * report sheet is (`frapp/chat/report-sheet.tsx`, whose reasons and send
 * are a message's, so it isn't bent to this): why, a few words more if the
 * member wants, and before Send exactly what goes with it, who reads it and
 * for how long, because this is the one place Frapp keeps AI text. It can't
 * be closed while the report is out: closing would throw it away. Like
 * every form sheet, Send sits at its foot and Cancel after its title, and
 * Cancel, a tap outside or a drag asks first once a reason or a note is
 * set.
 */
export function ReportAnswerSheet({
  askId,
  subject = "ask_answer",
  receipt,
  initialReason = null,
  onClose,
  onReported,
}: {
  /** The turn's id, or the summary's, which the report names. */
  askId: string;
  subject?: Extract<AiReportSubject, "ask_answer" | "chat_summary">;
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
  // confirms unseen (`aiReportKeepsText`, every "Report this" reads it). An
  // answer with no receipt keeps none of its text.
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
    <Sheet
      open
      onClose={close}
      title={AI_REPORT_COPY.titles[subject]}
      changed={reason !== initialReason || note.trim().length > 0}
      commit={{
        label: AI_REPORT_COPY.send,
        unmet: reason ? null : AI_REPORT_COPY.reasonNeeded,
        pending: report.isPending || keepsText === null,
        onPress: () => void send(),
      }}
    >
      <View style={styles.body}>
        <Text style={styles.line}>{AI_REPORT_COPY.who_reads}</Text>
        <Text style={styles.prompt}>{AI_REPORT_COPY.prompt}</Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={AI_REPORT_COPY.prompt}
        >
          {AI_REPORT_REASONS.map((option) => {
            const chosen = option === reason;
            const label = AI_REPORT_COPY.reasons[option];
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: chosen }}
                onPress={() => setReason(option)}
                style={({ pressed }) => [styles.reason, pressed && styles.held]}
              >
                <Text style={styles.reasonLabel}>{label}</Text>
                {chosen ? <Symbol name="check" size="small" /> : null}
              </Pressable>
            );
          })}
        </View>
        <Field label={AI_REPORT_COPY.note_label}>
          <TextArea
            value={note}
            maxLength={AI_REPORT_NOTE_MAX_LENGTH}
            onChangeText={setNote}
          />
        </Field>
        {/* What goes with it, said before Send. */}
        <Text style={styles.attached}>
          {keepsText === null ? null : aiReportAttachedLine(subject, keepsText)}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  line: { ...text("label"), color: color.textMuted },
  prompt: { ...text("body", "semibold"), color: color.text },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
  },
  held: { opacity: opacity.pressed },
  reasonLabel: { flex: 1, ...text("body"), color: color.text },
  attached: { ...text("meta"), color: color.textMuted, minHeight: space[10] },
});
