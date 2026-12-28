import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useCouncil } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  councilNoticeView,
  useAnswerCouncilReview,
} from "@repo/hooks/use-council-review";
import {
  can,
  COUNCIL_NOTICE_WORDS as WORDS,
  COUNCIL_REFERENCE_MAX,
} from "@repo/validation";
import { useShellAccess } from "../shell/use-shell-access";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";

/**
 * Where the Frapp team's check of this council stands (#8756), at the top
 * of its Chat, its Chapters and its setup page: the phone's form of web's bar over every
 * page (`apps/web/frapp/council/council-notice-bar.tsx`), in the same words
 * by the same rule (`councilNoticeView`). It sits in the page rather than
 * floating, so it never covers a title. Draws nothing in a chapter.
 */
export function CouncilNotice() {
  const { chapter, permissions = [], council: isCouncil } = useShellAccess();
  const own = chapter as { id?: string } | undefined;
  const { data: council } = useCouncil(own?.id, { enabled: isCouncil });
  const [answering, setAnswering] = useState(false);
  const notice = isCouncil
    ? councilNoticeView(council, can("council:chapters_manage", permissions))
    : null;
  if (!notice) return null;
  const approved = notice.kind === "approved";
  return (
    <>
      <View style={[styles.strip, approved ? styles.approved : styles.waiting]}>
        <Symbol
          name={approved ? "done" : "waiting"}
          tint={approved ? color.ok : color.warn}
        />
        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={[notice.title, notice.line]
            .filter(Boolean)
            .join(" ")}
          style={styles.words}
        >
          <Text style={styles.title}>{notice.title}</Text>
          {notice.line ? <Text style={styles.line}>{notice.line}</Text> : null}
        </View>
        {notice.answers ? (
          <Button
            size="small"
            variant="main"
            label={WORDS.answer}
            onPress={() => setAnswering(true)}
          />
        ) : null}
      </View>
      {answering ? <AnswerSheet onClose={() => setAnswering(false)} /> : null}
    </>
  );
}

function AnswerSheet({ onClose }: { onClose: () => void }) {
  const [proof, setProof] = useState("");
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const send = useAnswerCouncilReview();
  const typed = proof.trim();
  const submit = () => {
    if (!typed || send.isPending) return;
    setFailure(null);
    send.mutate(typed, {
      onSuccess: () => {
        onClose();
        toast({ line: WORDS.sent, track: "council-notice: sent" });
      },
      onError: (error) =>
        setFailure(actionFailure(error, failureLine(error, WORDS.sendFailed))),
    });
  };
  useFailureToast(failure, {
    track: "council-notice: not sent",
    retry: submit,
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.answer}
      changed={typed !== ""}
      commit={{
        label: WORDS.send,
        pending: send.isPending,
        unmet: typed ? null : WORDS.needed,
        onPress: submit,
      }}
    >
      <Field label={WORDS.answerLabel}>
        <TextField
          value={proof}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          maxLength={COUNCIL_REFERENCE_MAX}
          onChangeText={setProof}
        />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginHorizontal: size.screenInset,
    marginBottom: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
  },
  waiting: {
    borderColor: color.warnEdge,
    backgroundColor: color.warnWash,
  },
  approved: { borderColor: color.line, backgroundColor: color.raised },
  words: { flex: 1, gap: space[0.5] },
  title: { ...text("body", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
});
