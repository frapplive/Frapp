import { Alert, type AlertButton, type AlertOptions } from "react-native";

/**
 * Frapp's own questions and notices, drawn in the app's dialog, never the
 * phone's system alert (Paul, 2026-12-14, #7947: a system alert in an app
 * "is like building a web app and making all of the confirmations like
 * browser alert pushes"). Web already asks through its own dialog.
 *
 * `appAlert` takes what `Alert.alert` takes, so a call site changes its
 * name and nothing else. The new tree's provider mounts the one host that
 * draws it (`frapp/ui/ask-host.tsx`); where no host is mounted (today's
 * frozen screens, a test with no provider) it falls back to the system
 * alert, so nothing goes unasked.
 */
export type AskButton = AlertButton;

export interface Asked {
  id: number;
  title: string;
  message: string | undefined;
  buttons: readonly AskButton[];
  options: AlertOptions | undefined;
}

let hosts = 0;
let next = 1;
let queue: readonly Asked[] = [];
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

/** Shows `title` in the app's dialog, as `Alert.alert` would. */
export function appAlert(
  title: string,
  message?: string,
  buttons?: readonly AskButton[],
  options?: AlertOptions,
): void {
  if (hosts === 0) {
    // Passes on only what the caller gave, as the system alert would see it.
    const given = [title, message, buttons ? [...buttons] : undefined, options];
    while (given.length > 1 && given[given.length - 1] === undefined)
      given.pop();
    (Alert.alert as (...args: unknown[]) => void)(...given);
    return;
  }
  queue = [
    ...queue,
    {
      id: next++,
      title,
      message,
      buttons: buttons && buttons.length > 0 ? buttons : [{ text: "OK" }],
      options,
    },
  ];
  changed();
}

/**
 * A yes-or-no question: true for the confirming answer, false for the way
 * out (a press on it, a tap outside, Android's back).
 */
export function ask({
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  /** The way out that changes nothing: "Keep editing" over unsaved words. */
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    appAlert(
      title,
      body,
      [
        { text: cancelLabel, style: "cancel", onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? "destructive" : "default",
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** For the host: the question showing now, or null. */
export function currentAsk(): Asked | null {
  return queue[0] ?? null;
}

/** For the host: the question was answered or dismissed. */
export function settleAsk(id: number): void {
  queue = queue.filter((asked) => asked.id !== id);
  changed();
}

/** For the host: called while it is mounted, so questions come to it. */
export function hostAsks(onChange: () => void): () => void {
  hosts += 1;
  listeners.add(onChange);
  return () => {
    hosts -= 1;
    listeners.delete(onChange);
    // With no host left, nothing can draw what is waiting: the screens
    // that asked are gone with it, so the questions go too.
    if (hosts === 0) queue = [];
  };
}
