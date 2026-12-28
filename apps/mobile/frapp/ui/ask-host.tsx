import { useSyncExternalStore } from "react";
import { currentAsk, hostAsks, settleAsk } from "@/lib/ask";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { useInFront } from "@repo/ui/phone/in-front";

/**
 * Draws Frapp's questions (`appAlert`, `ask` in `lib/ask.ts`) in the app's
 * own dialog (#7947), one at a time, in the order they were asked. Each
 * layout that draws the new look mounts one inside its `FrappUi` (`app/(app)`'s
 * layout and the join layout): not the provider itself, whose hooks the
 * dialog's own buttons read.
 *
 * The answers keep the order the call gave them, so the way out comes
 * first and the confirming answer last, at the trailing edge. A
 * destructive answer is red, the confirming one is the main button, and
 * the way out is quiet. A tap outside, Android's back or a screen reader's
 * escape is the way out: the cancel answer, or the only one, or the
 * question's own dismiss.
 */
export function AskHost() {
  // Subscribing is what makes this the host: while its screen is in view,
  // questions come here rather than to the system alert. An older screen
  // pushed over the new look (a chat opened from a push before the flip)
  // covers it, so it stops hosting and that screen's questions stay where
  // its member can see them.
  const inView = useInFront();
  const asked = useSyncExternalStore(
    inView ? hostAsks : notHosting,
    currentAsk,
    currentAsk,
  );
  if (!inView || !asked) return null;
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
      track="ask-host: asked title"
      open
      // Some are asked as a notification opens its page, so none waits
      // behind one.
      stays
      title={asked.title}
      line={asked.message || undefined}
      onClose={close}
      actions={asked.buttons.map((button, index) => (
        <Button
          key={`${asked.id}-${index}`}
          variant={
            button.style === "destructive"
              ? "danger"
              : button.style === "cancel" || index !== last
                ? "quiet"
                : "main"
          }
          label={button.text ?? "OK"}
          // A system-style ask's buttons are named by their place.
          track={`Ask button ${index + 1}`}
          onPress={() => answer(index)}
        />
      ))}
    />
  );
}

const notHosting = () => () => {};
