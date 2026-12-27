import {
  MESSAGE_REMINDER_PRESETS,
  messageReminderPresetTime,
} from "@repo/hooks/use-message-reminders";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * A menu's Remind me row, with its ready times beside it and "Pick a day
 * and time" last (R6Menu): a message's menu, and a reminder's own in Needs
 * you (#8301), where it reads "Remind me later". `onPick` opens the
 * `RemindDialog` its owner draws.
 */
export function remindEntry({
  label,
  onRemind,
  onPick,
}: {
  label: string;
  onRemind: (at: Date) => void;
  onPick: () => void;
}): MenuEntry {
  return {
    label,
    track: "Remind me",
    icon: <Symbol name="remind" />,
    onSelect: () => undefined,
    submenu: [
      ...MESSAGE_REMINDER_PRESETS.map((preset): MenuEntry => ({
        label: preset.label,
        track: "Remind me time",
        icon: <Symbol name="remind" />,
        onSelect: () => onRemind(messageReminderPresetTime(preset.id)),
      })),
      "separator",
      {
        label: MESSAGE_MENU_WORDS.remindPick,
        icon: <Symbol name="remindAt" />,
        onSelect: onPick,
      },
    ],
  };
}
