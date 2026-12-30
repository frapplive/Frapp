import {
  REPORT_REASON_CHOICES,
  useMessageReport,
  useOutsideReport,
  useReportForm,
  type ReportFormProps,
} from "@repo/hooks/moderation-forms";
import type { MetIn } from "@repo/hooks/shared-conversations-cache";
import { StyleSheet, Text, View } from "react-native";
import {
  REPORT_DETAILS_LABEL,
  REPORT_FORM_PROMPT,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";
import { useReportMessage, useReportOutside } from "@repo/hooks";
import { REPORT_DETAILS_MAX_LENGTH } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Field, TextArea } from "@repo/ui/phone/field";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, toast } from "@repo/ui/phone/toast";

const TOASTS = { toast, errorToast };

/**
 * Report a message on the phone (`useMessageReport`, #6978), web's
 * `ReportDialog` as a sheet.
 */
export function ReportSheet(props: {
  /** The message being reported, or `null` while the sheet is shut. */
  messageId: string | null;
  onClose: () => void;
}) {
  const report = useReportMessage();
  const form = useMessageReport({ ...props, report, toasts: TOASTS });
  return <ReportForm track="Report message" {...form} />;
}

/** Report someone at another chapter to Frapp (`useOutsideReport`). */
export function ReportOutsideSheet(props: {
  /** What is being reported, or `null` while the sheet is shut. */
  of: MetIn | null;
  onClose: () => void;
  /** It went, which answers a request. */
  onSent?: () => void;
}) {
  const report = useReportOutside();
  const form = useOutsideReport({ ...props, report, toasts: TOASTS });
  return <ReportForm track={form.title} {...form} />;
}

/**
 * The form itself, whatever is being reported and whoever reads it. It can't
 * be left while the report is out, as web's can't: closed then, it would say
 * nothing of a report that didn't go.
 */
export function ReportForm({
  open,
  track,
  line,
  pending,
  onSend,
  onClose,
}: ReportFormProps) {
  const form = useReportForm({ onSend, onClose });
  return (
    <Sheet
      track={track}
      open={open}
      onClose={form.close}
      title={REPORT_FORM_PROMPT}
      changed={form.changed}
      busy={pending}
      commit={{
        label: REPORT_SEND_LABEL,
        unmet: form.unmet,
        pending,
        onPress: form.send,
      }}
    >
      <View style={styles.body}>
        {line ? <Text style={styles.line}>{line}</Text> : null}
        <PickerList
          inline
          label={REPORT_FORM_PROMPT}
          value={form.reason}
          options={REPORT_REASON_CHOICES}
          onPick={form.setReason}
        />
        <Field label={REPORT_DETAILS_LABEL}>
          <TextArea
            value={form.details}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            onChangeText={form.setDetails}
          />
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[2] },
  line: { ...text("body"), color: color.textMuted },
});
