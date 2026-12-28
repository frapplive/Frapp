import { REMIND_TIMES, whenEntries } from "@repo/hooks/when-times";
import type { MenuEntry } from "@repo/ui/web/menu";

/**
 * A menu's Remind me row, with its ready times beside it and "Pick a day
 * and time" last (R6Menu): a message's menu, and a reminder's own in Needs
 * you (#8301), where it reads "Remind me later". `onPick` opens the
 * `WhenDialog` its owner draws.
 */
export const remindEntry = ({
  label,
  onRemind,
  onPick,
}: {
  label: string;
  onRemind: (at: Date) => void;
  onPick: () => void;
}): MenuEntry => ({
  label,
  track: "Remind me",
  icon: "remind",
  onSelect: () => undefined,
  submenu: whenEntries({
    times: REMIND_TIMES,
    opened: new Date(),
    onPick: onRemind,
    onOwn: onPick,
  }),
});
