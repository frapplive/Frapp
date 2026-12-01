import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useNewFrappPreview, useSetNewFrappPreview } from "@repo/hooks";
import { ListRow } from "@/components/list-section";
import {
  chatLaunchWindowLeftMs,
  takeChatLaunch,
} from "@/lib/chat/last-channel";

/** Where the new Frapp opens (`spec/ui/cutover.md`). */
export const NEW_FRAPP_HOME = "/x/messages";

/** Whether this account is on the preview allowlist, so You draws the row. */
export function useNewFrappAllowed(): boolean {
  return useNewFrappPreview().data?.allowed === true;
}

/**
 * "New Frapp" on You (cutover Stage 0, #6443): drawn only for an account on
 * the staging allowlist, so every other member sees You as it is. Turning it
 * on opens the new app's Messages.
 */
export function NewFrappRow({ leading }: { leading?: ReactNode }) {
  const router = useRouter();
  const preview = useNewFrappPreview();
  const setPreview = useSetNewFrappPreview();
  if (!preview.data?.allowed) return null;
  return (
    <ListRow
      label="New Frapp"
      leading={leading}
      value={preview.data.on ? "On" : "Off"}
      accessibilityHint="Opens the new Frapp. Current Frapp at its top brings you back."
      onPress={() => {
        if (setPreview.isPending) return;
        if (preview.data?.on) {
          router.replace(NEW_FRAPP_HOME);
          return;
        }
        setPreview.mutate(true, {
          onSuccess: () => router.replace(NEW_FRAPP_HOME),
        });
      }}
    />
  );
}

/**
 * A switched-on account opens the app in the new Frapp (cutover Stage 0).
 * Only from the launch's own landing: Chat home, or the last channel Chat
 * home's launch jump opened over it (`landing=1`), which usually lands
 * before this read answers. A notification or a link that opened a screen
 * keeps it, and once this launch has decided, a tab in the new shell that
 * opens today's screens isn't sent back. `ready` once the auth gate lets the
 * member into the tabs, so the stack it replaces into is drawn.
 *
 * Only inside the launch window chat home's own jump keeps
 * (`lib/chat/last-channel.ts`): a read that answers later (offline, a busy
 * server, a slow sign-in) finds the member reading or typing somewhere, and
 * moving them then would lose it. They open the new Frapp from You instead.
 */
export function useNewFrappLaunch({ ready }: { ready: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { landing } = useGlobalSearchParams<{ landing?: string }>();
  const preview = useNewFrappPreview({ enabled: ready });
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || preview.isPending) return;
    decided.current = true;
    if (chatLaunchWindowLeftMs() === 0) return;
    const onLanding =
      pathname === "/" || (pathname === "/chat-thread" && landing === "1");
    if (!preview.data?.on || !onLanding) return;
    // Chat home's jump to the last channel must not land over the new Frapp,
    // whether it has yet to claim the launch or is already reading for it.
    takeChatLaunch();
    router.replace(NEW_FRAPP_HOME);
  }, [preview.isPending, preview.data?.on, pathname, landing, router]);
}
