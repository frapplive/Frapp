import type { ReactNode } from "react";
import { useCallback, useEffect, useRef } from "react";
import {
  useFocusEffect,
  useGlobalSearchParams,
  usePathname,
  useRouter,
} from "expo-router";
import {
  newFrappFailureCopy,
  useNewFrappPreview,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { ListRow } from "@/components/list-section";
import {
  chatLaunchWindowLeftMs,
  takeChatLaunch,
} from "@/lib/chat/last-channel";
import { alertFailure } from "@/lib/failure-alert";
import { asRoute } from "@/lib/href";

/**
 * Where the new Frapp opens (`spec/ui/cutover.md`). Through `asRoute`, so
 * `lib/routes.spec.ts` checks it against the route files.
 */
export const NEW_FRAPP_HOME = asRoute("/x/chat");

/**
 * Whether a path is one of the new Frapp's (`/x/...`). The new tree draws
 * its own connection and recording pills over its screens
 * (`frapp/shell/status-pills.tsx`), so the current app's two step aside
 * there. Deleted with them at the cutover's sweep.
 */
export function isNewFrappPath(pathname: string): boolean {
  return pathname === "/x" || pathname.startsWith("/x/");
}

/**
 * A legacy screen the new Frapp has replaced hands an account whose preview
 * switch is on to the new one (`path`, a `/x/...` route), in its place, so
 * a notification, a link or a check-in code opens the new screen (#7005:
 * an event, and the check-in code, which the new Frapp doesn't take). `true`
 * while it hands off: the legacy screen then draws nothing and acts on
 * nothing. Read from the cached switch, so an account that isn't previewing
 * (or whose switch hasn't answered yet) keeps today's screen.
 */
export function useNewFrappHandoff(path: string | null): boolean {
  const router = useRouter();
  const on = useNewFrappPreview().data?.on === true;
  const handing = on && path !== null;
  useEffect(() => {
    if (handing && path) router.replace(asRoute(path));
  }, [handing, path, router]);
  return handing;
}

/** Whether this account is on the preview allowlist, so You draws the row. */
export function useNewFrappAllowed(): boolean {
  return useNewFrappPreview().data?.allowed === true;
}

/**
 * "New Frapp" on You (cutover Stage 0, #6443): drawn only for an account on
 * the staging allowlist, so every other member sees You as it is. Turning it
 * on opens the new app's Messages.
 *
 * It opens pushed over the tabs, as every screen outside them is
 * (`spec/ui/mobile/navigation.md` § Going back), so back from it lands here
 * on You. `replace` or `dismissTo` would put it in the tabs' place: nothing
 * would be under it, and a tab in its shell would then stack the tabs again.
 *
 * A push adds a screen each time, so it opens once a visit: a second press
 * that lands before the new screen covers the row (a double tap) would stack
 * a second copy, and back from the first would land on it instead of You.
 * The latch is a ref, claimed in the press itself, because a re-render is
 * too late to stop the second press. It is released when You has focus
 * again.
 */
export function NewFrappRow({ leading }: { leading?: ReactNode }) {
  const router = useRouter();
  const preview = useNewFrappPreview();
  const setPreview = useSetNewFrappPreview();
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opened.current = false;
      return undefined;
    }, []),
  );
  if (!preview.data?.allowed) return null;
  const open = () => {
    if (opened.current) return;
    opened.current = true;
    router.push(NEW_FRAPP_HOME);
  };
  const turnOn = () =>
    setPreview.mutate(true, {
      onSuccess: open,
      onError: (error) => {
        // The words web shows too; Try again only when it can help.
        const { title, body } = newFrappFailureCopy("open", error);
        alertFailure({ title, error, message: body, retry: turnOn });
      },
    });
  return (
    <ListRow
      label="New Frapp"
      leading={leading}
      value={preview.data.on ? "On" : "Off"}
      accessibilityHint="Opens the new Frapp. Back to the current Frapp, in the Profile tab's menu, brings you back."
      onPress={() => {
        if (setPreview.isPending) return;
        if (preview.data?.on) open();
        else turnOn();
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
 * member into the tabs, so the stack it opens over is drawn.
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
    // Either way it ends up over Chat home with nothing between, so back
    // from the new Frapp never depends on which answered first: pushed
    // over Chat home, or in place of the channel the jump opened over it.
    if (pathname === "/") router.push(NEW_FRAPP_HOME);
    else router.dismissTo(NEW_FRAPP_HOME);
  }, [preview.isPending, preview.data?.on, pathname, landing, router]);
}
