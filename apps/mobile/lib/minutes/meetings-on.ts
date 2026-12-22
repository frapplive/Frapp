import { appAlert } from "@/lib/ask";

/** A yes/no question as the platform's own alert; resolves `true` on yes. */
export function confirmAlert({
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
}: {
  title: string;
  body: string;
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
