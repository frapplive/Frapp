import { StyleSheet, Text, View } from "react-native";
import { PRESIDENCY_CLAIM_WORDS } from "@repo/validation";
import type { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import { color, space, text } from "@repo/theme/phone";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, toast } from "@repo/ui/phone/toast";

type PresidencyClaim = ReturnType<typeof usePresidencyClaim>;

/**
 * Claim presidency's confirm (#7517; spec/behavior/rbac.md § Presidency
 * Transfer "Edge case"), opened by the "This chapter needs a new
 * President" status mark beside every header's menu (`status-marks.tsx`),
 * which only the officer the status read says may claim it sees. A mark
 * holds no words, so the sheet carries what web's shell bar says beside its button
 * (`apps/web/frapp/shell/shell-notices.tsx`): the title, who can claim it,
 * then web's confirm and Claim presidency, the sheet's commit, with the
 * sheet's own Cancel after the title.
 */
export function PresidencyClaimSheet({
  open,
  onClose,
  presidency,
}: {
  open: boolean;
  onClose: () => void;
  presidency: PresidencyClaim;
}) {
  const words = PRESIDENCY_CLAIM_WORDS;
  const claim = async () => {
    onClose();
    const { ok, line } = await presidency.claim();
    (ok ? toast : errorToast)({ line, track: "presidency-claim: line" });
  };
  return (
    <Sheet
      track="presidency-claim: confirm title"
      open={open}
      onClose={onClose}
      title={words.confirmTitle}
      height="fit"
      commit={{
        label: words.claim,
        track: "presidency-claim: claim",
        pending: presidency.pending,
        onPress: () => void claim(),
      }}
    >
      <View style={styles.sheet}>
        {presidency.line ? (
          <Text style={styles.meta}>{presidency.line}</Text>
        ) : null}
        <Text style={styles.meta}>{words.confirmBody}</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space[1], paddingBottom: space[2] },
  meta: { ...text("meta"), color: color.textMuted },
});
