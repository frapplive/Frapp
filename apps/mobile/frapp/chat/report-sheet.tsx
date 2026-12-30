import {
  messageReportProblem,
  outsideReportWords,
} from "@repo/hooks/moderation-forms";
import type { MetIn } from "@repo/hooks/shared-conversations-cache";
import { useState } from "react";
import { useHeld } from "@repo/hooks/ask-first";
import { StyleSheet, Text, View } from "react-native";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_DETAILS_LABEL,
  REPORT_FORM_PROMPT,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_TITLE,
  reportSentBody,
} from "@repo/chat-core/report-copy";
import { useReportMessage, useReportOutside } from "@repo/hooks";
import { REPORT_DETAILS_MAX_LENGTH, toastLine } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Field, TextArea } from "@repo/ui/phone/field";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, toast } from "@repo/ui/phone/toast";

type ReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

const REASONS = REPORT_REASON_OPTIONS.map(({ reason, label }) => ({
  value: reason,
  label,
}));

/**
 * Report a message on the phone (#6978), web's `ReportDialog` as a sheet
 * with its words and reasons: why, and a few words more if the member
 * wants. The chapter's officers read it, or Frapp for a message between
 * chapters, and the member reported is never told.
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
                  : toastLine(
                      REPORT_SENT_TITLE,
                      reportSentBody(result.report.to),
                    ),
                track: "report-sheet: report sent",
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

/**
 * Reports someone at another chapter to Frapp's team: a conversation with them
 * whole, or the request they sent.
 */
export function ReportOutsideSheet({
  of,
  onClose,
  onSent,
}: {
  /** What is being reported, or `null` while the sheet is shut. */
  of: MetIn | null;
  onClose: () => void;
  /** It went, which answers a request. */
  onSent?: () => void;
}) {
  const report = useReportOutside();
  const words = outsideReportWords(useHeld(of));
  return (
    <ReportForm
      open={of !== null}
      track={words.title}
      line={words.line}
      pending={report.isPending}
      onClose={onClose}
      onSend={(reason, details, close) => {
        if (!of) return;
        report.mutate(
          { of, reason, details },
          {
            onSuccess: ({ alreadyReported }) => {
              toast({
                line: words.sent(alreadyReported),
                track: "report-sheet: outside report sent",
              });
              close();
              onSent?.();
            },
            onError: (error) =>
              errorToast({
                line: words.problem(error),
                track: "report-sheet: outside report failed",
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
  track,
  line,
  pending,
  onSend,
  onClose,
}: {
  open: boolean;
  /** What it is recorded under when it opens and closes. */
  track: string;
  /** Under its title, where who reads what isn't plain. */
  line?: string;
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
      title={REPORT_FORM_PROMPT}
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
        {line ? <Text style={styles.line}>{line}</Text> : null}
        <PickerList
          inline
          label={REPORT_FORM_PROMPT}
          value={reason}
          options={REASONS}
          onPick={setReason}
        />
        <Field label={REPORT_DETAILS_LABEL}>
          <TextArea
            value={details}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            onChangeText={setDetails}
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
