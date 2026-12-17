import { useEffect, useRef } from "react";
import {
  Redirect,
  Stack,
  useGlobalSearchParams,
  usePathname,
  type ErrorBoundaryProps,
} from "expo-router";
import { checkInTargetFrom } from "@repo/validation";
import { useTrackCurrentPathname } from "@/lib/current-pathname";
import {
  clearPendingCheckIn,
  rememberPendingCheckIn,
} from "@/lib/events/pending-check-in";
import { resolveAuthGate } from "@/lib/auth-gate";
import { useAuthSession } from "@/lib/auth-session";
import { FrappFonts } from "@/frapp/fonts";
import { MemberSheetProvider } from "@/frapp/directory/member-sheet";
import { AppGate } from "@/frapp/gate/app-gate";
import { SIGN_IN_FLOW_PATH } from "@/frapp/onboarding/join/join-paths";
import {
  FrappLayoutError,
  frappStackScreenLayout,
} from "@/frapp/root/frapp-error";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import {
  CHECK_IN_TOKEN_PARAM,
  EVENT_ID_PARAM,
  RESOURCES_FOLDER_PARAM,
  SHELL_PATHS,
  TABS,
} from "@/frapp/shell/places";
import { LANDING_THEN_PARAM } from "@/frapp/shell/land-in-app";
import { StatusLayer, StatusMarksProvider } from "@/frapp/shell/status-marks";
import { NEW_FRAPP_SCREEN, channelScreenOptions } from "@/frapp/shell/stack";
import { WhatsNewHost } from "@/frapp/shell/whats-new-host";
import { AskHost } from "@/frapp/ui/ask-host";
import { FrappUi } from "@/frapp/ui/provider";

/**
 * The stack opens on the tabs, so a link straight to a pushed screen
 * (`/notifications`, a push's event) still has the tabs under it to go
 * back to.
 */
export const unstable_settings = { anchor: "(tabs)" };

/**
 * Each of Resources' places is its own screen of one route (3C3, #7295),
 * told apart by its folder, so a step of the path pressed in a folder pops
 * back to that screen (`dismissTo`) rather than turning the one in front
 * into it.
 */
function resourcesScreenId({ params }: { params?: Record<string, unknown> }) {
  const folder = params?.[RESOURCES_FOLDER_PARAM];
  return typeof folder === "string" && folder ? folder : "top";
}

/**
 * Everything a member in a chapter sees (`spec/ui/cutover.md`): the four
 * tabs, and every other screen pushed over them in one native stack, so a
 * pushed screen goes back by the platform's own gesture.
 *
 * The auth gate is here, so it covers the pushed screens too: a signed-out
 * member who follows a link to one is sent to sign-in like one who opens
 * the app. Only a check-in link opened while signed out (#4767) is kept
 * across the sign-in, as its event (`pending-check-in.ts`); the `(auth)`
 * gate opens it after.
 *
 * `FrappUi` is the new tree's provider: the chapter's colour, the member's
 * accessibility settings, the new tree's own face paint, and the layer its
 * sheets, menus and dialogs draw in. `StatusMarksProvider` hands every
 * header the app's status marks (the connection, a recording, an update, a
 * vacant presidency), which each draws beside its menu; `StatusLayer` in
 * `over` carries the View as bar, and the marks while no header in front
 * draws them (`frapp/shell/status-marks.tsx`). `AppGate` holds every screen
 * until the account may see it (`resolveAppGate`, the rule web's gate reads
 * too). What's new opens by itself inside the gate (`WhatsNewHost`, #6697),
 * so it decides nothing while the gate is still deciding. A name pressed on
 * any screen opens that member's profile sheet (`MemberSheetProvider`).
 */
export default function AppLayout() {
  // What `openHref` compares a link against outside a component (#3723).
  useTrackCurrentPathname();
  const { status, chapterId, isChapterResolving } = useAuthSession();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
    [CHECK_IN_TOKEN_PARAM]?: string | string[];
    [LANDING_THEN_PARAM]?: string | string[];
  }>();
  const onEvent = pathname === SHELL_PATHS.event;
  // A kept check-in lands on Chat home carrying its event (`landInApp`):
  // delivered as surely as on the event itself, so a detour the gate takes
  // first (Welcome back, Terms) never leaves it kept.
  const then = params[LANDING_THEN_PARAM];
  const landingOnEvent =
    pathname === TABS.chat.path &&
    typeof then === "string" &&
    then.startsWith(`${SHELL_PATHS.event}?`);

  // A member signed out here (a sign-out, or a session the server ended)
  // leaves nothing for whoever signs in next: only a link opened while signed
  // out is kept across sign-in (#4767). The sign-in branch below keeps the
  // link as it renders; this runs after it and drops one kept by a sign-out.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (status === "authenticated") {
      wasSignedIn.current = true;
    } else if (status === "unauthenticated" && wasSignedIn.current) {
      wasSignedIn.current = false;
      clearPendingCheckIn();
    }
  }, [status]);
  // Once its event is open signed in, a kept check-in has been delivered.
  useEffect(() => {
    if (status === "authenticated" && (onEvent || landingOnEvent)) {
      clearPendingCheckIn();
    }
  }, [status, onEvent, landingOnEvent]);

  const destination = resolveAuthGate({
    status,
    chapterId,
    isChapterResolving,
  });

  if (destination === "hold") {
    return null;
  }

  if (destination === "sign-in") {
    // A check-in link scanned while signed out (`/event?id=…&t=…`, as
    // `+native-intent` opens one) waits for the sign-in. Nothing else is kept.
    const checkIn = onEvent
      ? checkInTargetFrom(params[EVENT_ID_PARAM], params[CHECK_IN_TOKEN_PARAM])
      : null;
    if (checkIn) rememberPendingCheckIn(checkIn);
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  }

  return (
    <FrappFonts>
      <StatusMarksProvider>
        <FrappUi over={<StatusLayer />}>
          <FrappShell>
            <AppGate>
              <MemberSheetProvider>
                <Stack
                  screenOptions={NEW_FRAPP_SCREEN}
                  screenLayout={frappStackScreenLayout}
                >
                  <Stack.Screen name="channel" options={channelScreenOptions} />
                  <Stack.Screen name="resources" getId={resourcesScreenId} />
                </Stack>
              </MemberSheetProvider>
              <WhatsNewHost />
            </AppGate>
          </FrappShell>
          {/* Frapp's own dialog for questions (#7947), over every screen. */}
          <AskHost />
        </FrappUi>
      </StatusMarksProvider>
    </FrappFonts>
  );
}

/**
 * This layout itself failing (its gate, its shell, a provider): the new
 * look's error, in place of the layout (3H, #7693). A screen's own failure
 * stops at its `screenLayout` boundary first.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <FrappLayoutError {...props} />;
}
