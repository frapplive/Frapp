import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLeaveGuard } from "@repo/hooks/unsaved-guard";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "./dialog";
import { LinkButton } from "@repo/ui/phone/link-button";

/**
 * The unsaved-changes guard (Paul, 2026-11-30): never lose
 * someone's work. The same hook, the same words and the same two answers as
 * web's.
 *
 * - **Leaving keeps the draft.** The swipe back, Android's back and another
 *   tab never ask anything: the form keeps what it held (`useKeptFormDraft`
 *   in `@repo/hooks`, which both apps share) and shows `DraftRestored` when
 *   it opens with a kept draft in it.
 * - **Cancel and the X ask first**, and only when work would be lost: route
 *   them through `attempt`. With nothing changed it just leaves; with a
 *   change it opens "Discard your changes?" with two quiet buttons, Keep
 *   editing and Discard in red words. A tap outside keeps the work.
 *
 * Draw `dialog` once, anywhere in the form.
 */
export function useUnsavedGuard({
  changed,
  line,
}: {
  /** Whether the form holds work that leaving would throw away. */
  changed: boolean;
  /** What changed, in the screen's words: "You changed your major and have not saved it." */
  line?: string;
}): {
  /** Runs `leave` now, or after Discard when there is work to lose. */
  attempt: (leave: () => void) => void;
  dialog: ReactNode;
} {
  const { leaving, attempt, keep, discard } = useLeaveGuard({ changed });
  const dialog = (
    <Dialog
      open={leaving}
      onClose={keep}
      title={UNSAVED_CHANGES_WORDS.title}
      line={line}
      actions={
        <>
          <Button label={UNSAVED_CHANGES_WORDS.keep} onPress={keep} />
          <Button
            variant="quietDanger"
            label={UNSAVED_CHANGES_WORDS.discard}
            onPress={discard}
          />
        </>
      }
    />
  );
  return { attempt, dialog };
}

/**
 * The mark on a form that opened with a kept draft in it: "Draft restored",
 * and the one way to throw it away.
 */
export function DraftRestored({
  onDiscard,
  disabled,
}: {
  onDiscard: () => void;
  /** While the draft is on its way out. */
  disabled?: boolean;
}) {
  return (
    <View style={styles.mark} accessibilityLiveRegion="polite">
      <Text style={styles.words}>{UNSAVED_CHANGES_WORDS.draftRestored}</Text>
      <Text
        style={styles.words}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        ·
      </Text>
      <LinkButton
        size="meta"
        label={UNSAVED_CHANGES_WORDS.discard}
        disabled={disabled}
        onPress={onDiscard}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: space[2] },
  words: { ...text("meta"), color: color.textMuted },
});
