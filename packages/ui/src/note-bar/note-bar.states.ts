import type { NoteBarProps } from "./note-bar.model";

const noop = () => {};
const phone = (pending: boolean) => ({
  symbol: "phoneApp" as const,
  says: "Your iPhone 14 is still signed in",
  action: { label: "Sign out", pending, onPress: noop },
});
const dismiss = { label: "Close", onPress: noop };

export const noteBarStates: Record<string, NoteBarProps> = {
  "one line": { label: "Signed in", lines: [phone(false)], dismiss },
  "two lines, the first under way": {
    label: "Signed in",
    lines: [
      phone(true),
      {
        symbol: "notificationsOff",
        says: "Notifications are off on this phone",
        action: { label: "Turn on", onPress: noop },
      },
    ],
    dismiss,
  },
};
