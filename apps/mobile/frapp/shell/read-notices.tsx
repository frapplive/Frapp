import { useMarkNotificationScreensSeen } from "@repo/hooks";
import { useAppActive } from "@/lib/use-app-active";
import { useInFront } from "@repo/ui/phone/in-front";

/**
 * Reads the notifications about a view while its screen is in front and the
 * app is open (web's `shell/read-notices.tsx`), for a page of Settings, whose
 * pathname `lib/notifications/seen-screens.ts` can't tell from the others.
 */
export function ReadNotices({ screen }: { screen: string }) {
  const active = useAppActive();
  const inFront = useInFront();
  useMarkNotificationScreensSeen([screen], { enabled: active && inFront });
  return null;
}
