import { type ReactNode, useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { color, space, text } from "../theme";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { LinkButton } from "./section-header";

/**
 * The unsaved-changes guard (Paul, 2026-11-30; principle 21): never lose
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
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const attempt = useCallback(
    (leave: () => void) => {
      if (changed) setLeaving(() => leave);
      else leave();
    },
    [changed],
  );
  const keep = () => setLeaving(null);
  const dialog = (
    <Dialog
      open={leaving !== null}
      onClose={keep}
      title={UNSAVED_CHANGES_WORDS.title}
      line={line}
      actions={
        <>
          <Button
            size="small"
            label={UNSAVED_CHANGES_WORDS.keep}
            onPress={keep}
          />
          <Button
            size="small"
            variant="quietDanger"
            label={UNSAVED_CHANGES_WORDS.discard}
            onPress={() => {
              const leave = leaving;
              setLeaving(null);
              leave?.();
            }}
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
export function DraftRestored({ onDiscard }: { onDiscard: () => void }) {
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
        onPress={onDiscard}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: space[2] },
  words: { ...text("meta"), color: color.textMuted },
});
