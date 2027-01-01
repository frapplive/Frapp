import { StyleSheet, Text, View } from "react-native";
import { useAiReportPolicy, useReportAi } from "@repo/hooks";
import {
  AI_REPORT_REASON_CHOICES,
  useAiReportForm,
  type AiReportFormProps,
} from "@repo/hooks/use-ai-report-form";
import { AI_REPORT_COPY, AI_REPORT_NOTE_MAX_LENGTH } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextArea } from "@repo/ui/phone/field";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, toast } from "@repo/ui/phone/toast";

/**
 * Report this, for an Ask answer on the phone (3E5, #7366), opened from the
 * answer's "...", for a line of "While you were away" (#8298), which reports
 * the summary, and for a suggested task from minutes (#7289). Web's
 * `apps/web/frapp/ask/report-answer-dialog.tsx` as a sheet, on the same form
 * (`useAiReportForm`), drawn as chat's report sheet is
 * (`frapp/chat/report-sheet.tsx`, whose reasons and send are a message's, so
 * it isn't bent to this).
 */
export function ReportAnswerSheet(props: AiReportFormProps) {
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
    <Sheet
      open
      onClose={props.onClose}
      title={AI_REPORT_COPY.prompt}
      meta={AI_REPORT_COPY.who_reads}
      track={form.title}
      changed={form.changed}
      busy={form.sending}
      commit={{
        label: AI_REPORT_COPY.send,
        unmet: form.unmet,
        pending: form.waiting,
        onPress: form.send,
      }}
    >
      <View style={styles.body}>
        <PickerList
          inline
          label={AI_REPORT_COPY.prompt}
          value={form.reason}
          options={AI_REPORT_REASON_CHOICES}
          onPick={form.setReason}
        />
        <Field label={AI_REPORT_COPY.note_label}>
          <TextArea
            value={form.note}
            maxLength={AI_REPORT_NOTE_MAX_LENGTH}
            onChangeText={form.setNote}
          />
        </Field>
        {/* What goes with it, said before Send. */}
        <Text style={styles.attached}>{form.attached}</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[2] },
  attached: { ...text("meta"), color: color.textMuted, minHeight: space[10] },
});
