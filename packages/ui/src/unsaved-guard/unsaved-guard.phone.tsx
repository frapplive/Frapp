import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useLeaveGuard } from "@repo/hooks/unsaved-guard";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { Button } from "../button/button.phone";
import { Dialog } from "../dialog/dialog.phone";
import { LinkButton } from "../link-button/link-button.phone";
import { phoneLook } from "../look/phone";
import { unsavedGuardLook } from "./unsaved-guard.look";
import type { DraftRestoredProps } from "./unsaved-guard.model";

const ui = phoneLook(unsavedGuardLook);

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
}: DraftRestoredProps & { onDiscard: () => void }) {
  return (
    <View {...ui("mark")} accessibilityLiveRegion="polite">
      <Text {...ui("words")}>{UNSAVED_CHANGES_WORDS.draftRestored}</Text>
      <Text
        {...ui("words")}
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
