import { messageReportProblem } from "@repo/hooks/moderation-forms";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_FORM_PROMPT,
  REPORT_FORM_TITLE,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_BODY,
  REPORT_SENT_TITLE,
} from "@repo/chat-core/report-copy";
import { useReportMessage } from "@repo/hooks";
import { REPORT_DETAILS_MAX_LENGTH } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { errorToast, toast, toastLine } from "../ui/toast";

type ReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

/**
 * Report a message on the phone (#6978), web's `ReportDialog` as a sheet
 * with its words and reasons: why, and a few words more if the member
 * wants. It goes to the chapter's officers, and the member reported is
 * never told.
 */
export function ReportSheet({
  messageId,
  onClose,
}: {
  /** The message being reported, or `null` while the sheet is shut. */
  messageId: string | null;
  onClose: () => void;
}) {
  const report = useReportMessage();
  return (
    <ReportForm
      open={messageId !== null}
      title={REPORT_FORM_TITLE}
      track="Report message"
      pending={report.isPending}
      onClose={onClose}
      onSend={(reason, details, close) => {
        if (!messageId) return;
        report.mutate(
          { messageId, reason, details },
          {
            onSuccess: (result) => {
              toast({
                line: result.alreadyReported
                  ? toastLine(REPORT_ALREADY_TITLE, REPORT_ALREADY_BODY)
                  : toastLine(REPORT_SENT_TITLE, REPORT_SENT_BODY),
              });
              close();
            },
            onError: (error) =>
              errorToast({
                line: messageReportProblem(error),
                track: "report-sheet: toast line",
              }),
          },
        );
      }}
    />
  );
}

/** The form itself, whatever is being reported and whoever reads it. */
export function ReportForm({
  open,
  title,
  track,
  pending,
  onSend,
  onClose,
}: {
  open: boolean;
  title: string;
  /** What it is recorded under when it opens and closes. */
  track: string;
  pending: boolean;
  /** `close` once it has gone: a failure keeps what was written. */
  onSend: (reason: ReportReason, details: string, close: () => void) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const close = () => {
    setReason(null);
    setDetails("");
    onClose();
  };
  return (
    <Sheet
      track={track}
      open={open}
      onClose={close}
      title={title}
      changed={reason !== null || details !== ""}
      commit={{
        label: REPORT_SEND_LABEL,
        unmet: reason ? null : REPORT_REASON_NEEDED,
        pending,
        onPress: () => {
          if (reason) onSend(reason, details, close);
        },
      }}
    >
      <View style={styles.body}>
        <Text style={styles.prompt}>{REPORT_FORM_PROMPT}</Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={REPORT_FORM_PROMPT}
        >
          {REPORT_REASON_OPTIONS.map((option) => {
            const chosen = option.reason === reason;
            return (
              <Pressable
                key={option.reason}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked: chosen }}
                onPress={() => setReason(option.reason)}
                style={({ pressed }) => [styles.reason, pressed && styles.held]}
              >
                <Text style={styles.reasonLabel}>{option.label}</Text>
                {chosen ? <Symbol name="check" size="small" /> : null}
              </Pressable>
            );
          })}
        </View>
        <TextArea
          value={details}
          maxLength={REPORT_DETAILS_MAX_LENGTH}
          onChangeText={setDetails}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  prompt: { ...text("body", "semibold"), color: color.text },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
  },
  held: { backgroundColor: color.fillActive },
  reasonLabel: { flex: 1, ...text("body"), color: color.text },
});
