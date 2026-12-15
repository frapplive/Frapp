import { StyleSheet, Text, View } from "react-native";
import { CONTROL_WORDS, PRESIDENCY_CLAIM_WORDS } from "@repo/validation";
import type { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

type PresidencyClaim = ReturnType<typeof usePresidencyClaim>;

/**
 * Claim presidency's confirm (#7517; spec/behavior/rbac.md § Presidency
 * Transfer "Edge case"), opened by the "This chapter needs a new
 * President" status mark beside every header's menu (`status-marks.tsx`),
 * which only the officer the status read says may claim it sees. A mark
 * holds no words, so the sheet carries what web's shell bar says beside its button
 * (`apps/web/frapp/shell/shell-notices.tsx`): the title, who can claim it,
 * then web's confirm, Cancel and Claim presidency.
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
    const { line } = await presidency.claim();
    toast({ line });
  };
  return (
    <Sheet open={open} onClose={onClose} label={words.title} height="fit">
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.title}>
            {words.confirmTitle}
          </Text>
          {presidency.line ? (
            <Text style={styles.meta}>{presidency.line}</Text>
          ) : null}
          <Text style={styles.meta}>{words.confirmBody}</Text>
        </View>
        <View style={styles.actions}>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            label={words.claim}
            pending={presidency.pending}
            onPress={() => void claim()}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  head: { gap: space[1] },
  title: { ...text("title"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
