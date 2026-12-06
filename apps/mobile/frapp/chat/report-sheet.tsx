import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_FAILED_TITLE,
  REPORT_FORM_PROMPT,
  REPORT_FORM_TITLE,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_BODY,
  REPORT_SENT_TITLE,
  reportFailureBody,
} from "@repo/chat-core/report-copy";
import { CHAT_REPORT_DETAILS_MAX_LENGTH, useReportMessage } from "@repo/hooks";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

type ChatReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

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
  const [reason, setReason] = useState<ChatReportReason | null>(null);
  const [details, setDetails] = useState("");
  const report = useReportMessage();
  const close = () => {
    setReason(null);
    setDetails("");
    onClose();
  };
  const send = () => {
    if (!messageId || !reason) return;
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
          toast({
            line: toastLine(REPORT_FAILED_TITLE, reportFailureBody(error)),
          }),
      },
    );
  };
  return (
    <Sheet open={messageId !== null} onClose={close} title={REPORT_FORM_TITLE}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
        <Text style={styles.prompt}>{REPORT_FORM_PROMPT}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={REPORT_FORM_PROMPT}>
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
          maxLength={CHAT_REPORT_DETAILS_MAX_LENGTH}
          onChangeText={setDetails}
        />
        <View style={styles.send}>
          <Button
            variant="main"
            label={REPORT_SEND_LABEL}
            unmet={reason ? null : REPORT_FORM_PROMPT}
            pending={report.isPending}
            onPress={send}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

/** A title and its line as one toast line, as web's `toastLine` joins them. */
function toastLine(title: string, body: string): string {
  return /[.!?]$/.test(title) ? `${title} ${body}` : `${title}. ${body}`;
}

const styles = StyleSheet.create({
  body: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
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
