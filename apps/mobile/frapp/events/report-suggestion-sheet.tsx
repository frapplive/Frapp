import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { codeOf } from "@repo/api-sdk";
import { useAiReportPolicy, useReportAi } from "@repo/hooks/use-ai-report";
import {
  AI_REPORT_COPY,
  AI_REPORT_NOTE_MAX_LENGTH,
  AI_REPORT_REASONS,
  aiReportAttachedLine,
  type AiReportReason,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";

/**
 * Report this, for a suggested task on posted minutes (cutover 3B7, #7289;
 * `spec/behavior/ai.md` § Stored AI text): why, a few words more if the
 * member wants, and before Send what goes with it and who reads it. Web's
 * twin is `apps/web/frapp/ask/report-answer-dialog.tsx` with its
 * `ai_suggestion` subject; both say `AI_REPORT_COPY`'s words.
 */
export function ReportSuggestionSheet({
  suggestionId,
  onClose,
  onReported,
}: {
  /** The suggestion being reported, or `null` while the sheet is shut. */
  suggestionId: string | null;
  onClose: () => void;
  onReported: (suggestionId: string) => void;
}) {
  const policy = useAiReportPolicy({ enabled: suggestionId !== null });
  const report = useReportAi();
  const [reason, setReason] = useState<AiReportReason | null>(null);
  const [note, setNote] = useState("");
  // Until the server has said whether it keeps text, Send waits; if that
  // read fails, the line says the most a report could keep.
  const keepsText = policy.data
    ? policy.data.keeps_text
    : policy.isError || policy.data === null
      ? true
      : null;
  const close = () => {
    if (report.isPending) return;
    setReason(null);
    setNote("");
    onClose();
  };
  const send = () => {
    if (!suggestionId || !reason || keepsText === null) return;
    report.mutate(
      { subject: "ai_suggestion", subjectId: suggestionId, reason, note },
      {
        onSuccess: (filed) => {
          toast({
            line: filed.already_reported
              ? toastLine(
                  AI_REPORT_COPY.already_title,
                  AI_REPORT_COPY.already_body,
                )
              : toastLine(AI_REPORT_COPY.sent_title, AI_REPORT_COPY.sent_body),
          });
          onReported(suggestionId);
          setReason(null);
          setNote("");
          onClose();
        },
        onError: (error) =>
          toast({
            line:
              codeOf(error) === "ai.report.not_found"
                ? AI_REPORT_COPY.gone
                : AI_REPORT_COPY.failed,
          }),
      },
    );
  };
  return (
    <Sheet
      scrolls={false}
      open={suggestionId !== null}
      onClose={close}
      title={AI_REPORT_COPY.titles.ai_suggestion}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
        <TextArea
          value={note}
          maxLength={AI_REPORT_NOTE_MAX_LENGTH}
          onChangeText={setNote}
          accessibilityLabel={AI_REPORT_COPY.note_label}
          placeholder={AI_REPORT_COPY.note_label}
        />
        {/* What goes with it, said before Send. */}
        {keepsText === null ? null : (
          <Text style={styles.line}>
            {aiReportAttachedLine("ai_suggestion", keepsText)}
          </Text>
        )}
        <View style={styles.send}>
          <Button
            variant="main"
            label={AI_REPORT_COPY.send}
            unmet={reason ? null : AI_REPORT_COPY.prompt}
            pending={report.isPending || keepsText === null}
            onPress={send}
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
  line: { ...text("meta"), color: color.textMuted },
  prompt: { ...text("body", "semibold"), color: color.text },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
  },
  held: { backgroundColor: color.fillActive },
  reasonLabel: { flex: 1, ...text("body"), color: color.text },
  send: { alignItems: "flex-end" },
});
