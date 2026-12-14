import { useSyncExternalStore } from "react";
import { currentAsk, hostAsks, settleAsk } from "@/lib/ask";
import { Button } from "./button";
import { Dialog } from "./dialog";

/**
 * Draws Frapp's questions (`appAlert`, `ask` in `lib/ask.ts`) in the app's
 * own dialog (#7947), one at a time, in the order they were asked. Mounted
 * once, by the new tree's provider.
 *
 * The answers keep the order the call gave them, so the way out comes
 * first and the confirming answer last, at the trailing edge. A
 * destructive answer is red, the confirming one is the main button, and
 * the way out is quiet. A tap outside, Android's back or a screen reader's
 * escape is the way out: the cancel answer, or the only one, or the
 * question's own dismiss.
 */
export function AskHost() {
  // Subscribing is what makes this the host: while it is mounted, questions
  // come here rather than to the system alert.
  const asked = useSyncExternalStore(hostAsks, currentAsk, currentAsk);
  if (!asked) return null;
  const answer = (index: number) => {
    settleAsk(asked.id);
    asked.buttons[index]?.onPress?.();
  };
  const close = () => {
    const out = asked.buttons.findIndex((button) => button.style === "cancel");
    if (out >= 0) return answer(out);
    if (asked.buttons.length === 1) return answer(0);
    if (asked.options?.cancelable === false) return;
    settleAsk(asked.id);
    asked.options?.onDismiss?.();
  };
  const last = asked.buttons.length - 1;
  return (
    <Dialog
      open
      title={asked.title}
      line={asked.message || undefined}
      onClose={close}
      actions={asked.buttons.map((button, index) => (
        <Button
          key={`${asked.id}-${index}`}
          size="base"
          variant={
            button.style === "destructive"
              ? "danger"
              : button.style === "cancel" || index !== last
                ? "quiet"
                : "main"
          }
          label={button.text ?? "OK"}
          onPress={() => answer(index)}
        />
      ))}
    />
  );
}
