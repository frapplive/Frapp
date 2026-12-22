import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { NavigationContext } from "expo-router/react-navigation";
import { currentAsk, hostAsks, settleAsk } from "@/lib/ask";
import { Button } from "./button";
import { Dialog } from "./dialog";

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
  const inView = useInView();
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
          // A system-style ask's buttons are named by their place.
          track={`Ask button ${index + 1}`}
          onPress={() => answer(index)}
        />
      ))}
    />
  );
}

const notHosting = () => () => {};

/**
 * Whether the screen this host sits in is the one in view. Outside a
 * navigator (a test, a provider drawn on its own) it always is.
 */
function useInView(): boolean {
  const context = useContext(NavigationContext);
  // A screen's stand-in that can't say (a spec's bare object) counts as
  // in view, as no navigator does.
  const navigation =
    typeof context?.isFocused === "function" &&
    typeof context.addListener === "function"
      ? context
      : null;
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    const shown = navigation.addListener("focus", () => setFocused(true));
    const covered = navigation.addListener("blur", () => setFocused(false));
    return () => {
      shown();
      covered();
    };
  }, [navigation]);
  return focused;
}
