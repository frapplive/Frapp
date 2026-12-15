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
import { NEW_FRAPP_ROW_WORDS } from "@repo/validation";
import { ListRow } from "@/components/list-section";
import { HairlineChip } from "@/components/status-chip";
import {
  chatLaunchWindowLeftMs,
  launchWasTapped,
  takeChatLaunch,
} from "@/lib/chat/last-channel";
import { alertFailure } from "@/lib/failure-alert";
import { asRoute } from "@/lib/href";
import {
  phoneNewFrappOf,
  useNewFrappMemory,
  useRememberPreviewAnswer,
} from "@/frapp/onboarding/join/new-frapp-memory";

/**
 * Where the new Frapp opens (`spec/ui/cutover.md`). Through `asRoute`, so
 * `lib/routes.spec.ts` checks it against the route files.
 */
export const NEW_FRAPP_HOME = asRoute("/x/chat");

/**
 * Whether a path is one of the new Frapp's (`/x/...`). The new tree draws
 * the connection and the recording as status marks beside its headers'
 * menus (`frapp/shell/status-marks.tsx`), so the current app's two pills
 * step aside there. Deleted with them at the cutover's sweep.
 */
export function isNewFrappPath(pathname: string): boolean {
  return pathname === "/x" || pathname.startsWith("/x/");
}

/** Whether the API lets this account preview (every account since 2026-12-10), so You draws the row. */
export function useNewFrappAllowed(): boolean {
  return useNewFrappPreview().data?.allowed === true;
}

/**
 * "New Frapp" on You (cutover Stage 0, #6443): every account sees it since
 * 2026-12-10, tagged Beta (#6484) in the words web's row uses
 * (`NEW_FRAPP_ROW_WORDS`); if the API ever answers `allowed: false`, this
 * draws no row. Turning it on opens the new app's Messages.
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
      label={NEW_FRAPP_ROW_WORDS.label}
      leading={leading}
      value={preview.data.on ? "On" : "Off"}
      // The row is one accessibility element, so the tag is read in its hint.
      trailing={<HairlineChip label={NEW_FRAPP_ROW_WORDS.beta} />}
      accessibilityHint={`${NEW_FRAPP_ROW_WORDS.beta}. Opens the new Frapp. Back to the current Frapp, in the Profile tab's menu, brings you back.`}
      onPress={() => {
        if (setPreview.isPending) return;
        if (preview.data?.on) open();
        else turnOn();
      }}
    />
  );
}

/**
 * An account on the new look opens the app in it (cutover Stage 0; the
 * default since #8023). Only from the launch's own landing: Chat home, or
 * the last channel Chat home's launch jump opened over it (`landing=1`). A
 * notification or a link that opened a screen keeps it, and once this
 * launch has decided, a tab in the new shell that opens today's screens
 * isn't sent back. `ready` once the auth gate lets the member into the
 * tabs, so the stack it opens over is drawn.
 *
 * It decides by the phone's memory first (`phoneNewFrappOf`): a phone that
 * remembers the new look, or remembers nothing (a fresh install, where the
 * new look is the default), opens it at once, without waiting for the API.
 * The API's answer then corrects it: an account that picked the previous
 * look on another device is sent back by the new Frapp's layout. A phone
 * that remembers the previous look waits for the API, as before, so an
 * account moved over by the default flip still lands in the new look.
 *
 * Only inside the launch window chat home's own jump keeps
 * (`lib/chat/last-channel.ts`): a read that answers later (offline, a busy
 * server, a slow sign-in) finds the member reading or typing somewhere, and
 * moving them then would lose it. They open the new Frapp from You instead.
 * Every answer the API gives is written to the phone's memory here.
 */
export function useNewFrappLaunch({ ready }: { ready: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { landing } = useGlobalSearchParams<{ landing?: string }>();
  const preview = useNewFrappPreview({ enabled: ready });
  useRememberPreviewAnswer(preview);
  const { remembered } = useNewFrappMemory();
  const decided = useRef(false);
  const answered = preview.data !== undefined;
  const on = phoneNewFrappOf(preview.data, remembered);
  useEffect(() => {
    if (decided.current || !ready) return;
    // Remembering the previous look (or nothing read yet) waits for the
    // account's answer; remembering the new look doesn't.
    if (!answered && on !== true && preview.isPending) return;
    decided.current = true;
    // A notification tap decides where the member goes: deciding from the
    // memory can come before the tapped screen shows in `pathname`.
    if (chatLaunchWindowLeftMs() === 0 || launchWasTapped()) return;
    const onLanding =
      pathname === "/" || (pathname === "/chat-thread" && landing === "1");
    if (on !== true || !onLanding) return;
    // Chat home's jump to the last channel must not land over the new Frapp,
    // whether it has yet to claim the launch or is already reading for it.
    takeChatLaunch();
    // Either way it ends up over Chat home with nothing between, so back
    // from the new Frapp never depends on which answered first: pushed
    // over Chat home, or in place of the channel the jump opened over it.
    if (pathname === "/") router.push(NEW_FRAPP_HOME);
    else router.dismissTo(NEW_FRAPP_HOME);
  }, [ready, answered, on, preview.isPending, pathname, landing, router]);
}
