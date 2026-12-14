import { AtSign, Bell, BellOff, Clock, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import type { channelNotificationState } from "@repo/hooks";
import {
  END_MUTE_LABEL,
  MUTE_FOR_A_WHILE_LABEL,
  type ChannelNotificationPick,
} from "@repo/validation";
import type { MenuEntry } from "../ui/menu";

const LEVEL_ICONS: Record<ChannelNotificationPick, ReactNode> = {
  follow: <SlidersHorizontal />,
  all: <Bell />,
  mentions: <AtSign />,
  off: <BellOff />,
};

/**
 * A conversation's Notifications submenu (#7833, #7899): its levels, each
 * with what it means, then Mute for a while and its lengths, or the mute
 * that is running and End mute. The one builder behind every web menu that
 * picks a level (a channel row's, a header's ⋯, a direct conversation's),
 * so Mute for a while is offered wherever a level is.
 */
export function notificationEntries(
  notify: Pick<
    ReturnType<typeof channelNotificationState>,
    "levels" | "picked" | "mutedUntil" | "mutedLabel" | "muteLengths"
  >,
  writes: {
    pick: (level: ChannelNotificationPick) => void;
    muteFor: (ms: number) => void;
    unmute: () => void;
  },
): MenuEntry[] {
  const entries: MenuEntry[] = notify.levels.map((level) => ({
    label: level.label,
    detail: level.detail,
    icon: LEVEL_ICONS[level.value],
    checked: level.value === notify.picked,
    onSelect: () => writes.pick(level.value),
  }));
  if (notify.mutedUntil) {
    entries.push("separator", {
      label: END_MUTE_LABEL,
      detail: notify.mutedLabel ?? undefined,
      icon: <Bell />,
      onSelect: writes.unmute,
    });
  } else if (notify.muteLengths.length > 0) {
    entries.push("separator", {
      label: MUTE_FOR_A_WHILE_LABEL,
      icon: <Clock />,
      onSelect: () => undefined,
      submenu: notify.muteLengths.map((length) => ({
        label: length.label,
        icon: <Clock />,
        onSelect: () => writes.muteFor(length.ms),
      })),
    });
  }
  return entries;
}
