import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { notificationPromise } from "@repo/hooks/notification-rows";
import type { NotificationItem } from "@repo/hooks/use-notification-list";
import { getRecorder } from "@repo/observability/identified-posthog";
import { Notification } from "@repo/ui/phone/notification";
import { systemAvatar } from "../chat/system-avatar";
import { notificationPath, screensOf } from "./notification-path";
import { ONE_PRESS, useShellNav } from "./use-shell-nav";

/**
 * What a press on a notification does: it is read, and the place it belongs
 * to opens (`NOTIFICATION_PLACE` in `@repo/hooks`).
 */
export function useOpenNotification() {
  const open = useShellNav();
  // A row's screen is on its way, and the list still shows until it covers it.
  // Another row pressed then is not pressed at all: it opens nothing, stays
  // unread, and the first is still the one the recorder follows. It lets go
  // by itself too: on Profile, one that leads to Profile brings no new screen.
  const left = useRef(-Infinity);
  useFocusEffect(
    useCallback(() => {
      left.current = -Infinity;
    }, []),
  );
  return (item: NotificationItem, path: string | null) => {
    const now = Date.now();
    if (now - left.current < ONE_PRESS) return;
    if (path) left.current = now;
    item.read();
    const press = getRecorder()?.notificationPressed(() => ({
      id: item.key,
      was: "open",
      ...notificationPromise(item, item.destination, screensOf),
    }));
    if (path) {
      press?.went();
      open(path);
    } else press?.stayed();
  };
}

/** One notification, in the list of them and on your Profile. */
export function NotificationRow({
  item,
  onPress,
}: {
  item: NotificationItem;
  onPress: ReturnType<typeof useOpenNotification>;
}) {
  const path = item.destination && notificationPath(item.destination);
  return (
    <Notification
      item={item}
      crest={systemAvatar()}
      onPress={path || item.unread ? () => onPress(item, path) : undefined}
    />
  );
}
