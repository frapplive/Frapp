import {
  useMarkJoinRequestNoticesSeen,
  useMarkNotificationScreensSeen,
} from "@repo/hooks";
import { useAppActive } from "@/lib/use-app-active";
import { useInFront } from "@repo/ui/phone/in-front";

/**
 * Reads the notifications about a view while its screen is in front and the
 * app is open (web's `shell/read-notices.tsx`), for a page of Settings, whose
 * pathname `lib/notifications/seen-screens.ts` can't tell from the others.
 */
export function ReadNotices({ screen }: { screen: string }) {
  useMarkNotificationScreensSeen([screen], { enabled: useLookedAt() });
  return null;
}

/**
 * The same for who asked to join a council, on the list of them, which draws
 * as many as it `shows`.
 */
export function ReadJoinRequestNotices({ shows }: { shows: number }) {
  useMarkJoinRequestNoticesSeen({ enabled: useLookedAt(), shows });
  return null;
}

function useLookedAt(): boolean {
  const active = useAppActive();
  const inFront = useInFront();
  return active && inFront;
}
