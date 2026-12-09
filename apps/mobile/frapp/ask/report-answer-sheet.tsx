import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { codeOf } from "@repo/api-sdk";
import { useAiReportPolicy, useReportAi } from "@repo/hooks";
import {
  AI_REPORT_COPY,
  AI_REPORT_NOTE_MAX_LENGTH,
  AI_REPORT_REASONS,
  aiReportAttachedLine,
  type AiReportReason,
} from "@repo/validation";
import { color, opacity, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Field, TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";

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
 * Report this, for an Ask answer on the phone's new Ask page (3E5, #7366;
 * `spec/behavior/ai.md` § Stored AI text), opened from the answer's "...".
 * Web's `frapp/ask/report-answer-dialog.tsx` as a sheet, drawn as chat's
 * report sheet is (`frapp/chat/report-sheet.tsx`, whose reasons and send
 * are a message's, so it isn't bent to this): why, a few words more if the
 * member wants, and before Send exactly what goes with it, who reads it and
 * for how long, because this is the one place Frapp keeps AI text. It can't
 * be closed while the report is out: closing would throw it away.
 */
export function ReportAnswerSheet({
  askId,
  receipt,
  initialReason = null,
  onClose,
  onReported,
}: {
  /** The turn's id, which the report names. */
  askId: string;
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
  const keepsText = serverKeeps === null ? null : serverKeeps && !!receipt;

  const close = () => {
    if (!report.isPending) onClose();
  };

  async function send() {
    if (!reason || keepsText === null || report.isPending) return;
    setFailure(null);
    try {
      const filed = await report.mutateAsync({
        subject: "ask_answer",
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
    <Sheet open onClose={close} title={AI_REPORT_COPY.titles.ask_answer}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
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
          {keepsText === null
            ? null
            : aiReportAttachedLine("ask_answer", keepsText)}
        </Text>
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            size="base"
            label={AI_REPORT_COPY.cancel}
            onPress={close}
          />
          <Button
            size="base"
            variant="main"
            label={AI_REPORT_COPY.send}
            unmet={reason ? null : AI_REPORT_COPY.prompt}
            pending={report.isPending || keepsText === null}
            onPress={() => void send()}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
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
  failure: { ...text("meta"), color: color.bad },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
