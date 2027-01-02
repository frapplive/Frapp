import { useEffect, useRef } from "react";
import {
  Redirect,
  Stack,
  useGlobalSearchParams,
  usePathname,
  type ErrorBoundaryProps,
} from "expo-router";
import { useTrackCurrentPathname } from "@/lib/current-pathname";
import { resolveAuthGate } from "@/lib/auth-gate";
import { useAuthSession } from "@/lib/auth-session";
import {
  clearPendingLink,
  peekPendingLink,
  rememberPendingLink,
  screenAddress,
} from "@/lib/links/pending-link";
import { AppGate } from "@/frapp/gate/app-gate";
import { SIGN_IN_FLOW_PATH, isBeforeAppPath } from "@/frapp/start/paths";
import {
  FrappLayoutError,
  frappStackScreenLayout,
} from "@/frapp/root/frapp-error";
import {
  BackworkReaderPage,
  useEndBackworkUpload,
} from "@/frapp/resources/backwork-reader";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import {
  LANDING_THEN_PARAM,
  RESOURCES_FOLDER_PARAM,
} from "@/frapp/shell/places";
import { PagesAhead } from "@/frapp/shell/pages-ahead";
import { RatingHost } from "@/frapp/shell/rating-host";
import { StatusLayer, StatusMarksProvider } from "@/frapp/shell/status-marks";
import {
  NEW_FRAPP_SCREEN,
  channelScreenOptions,
  swipeBackListeners,
} from "@/frapp/shell/stack";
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
 * the app. The link is kept across the sign-in (`lib/links/pending-link.ts`),
 * and the `(auth)` gate opens it after.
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
 * so it decides nothing while the gate is still deciding, and the store's
 * rating prompt waits for its moment there too (`RatingHost`, #9409), and every
 * page's list loads ahead of its tap (`PagesAhead`, #9459). A name pressed on
 * any screen opens that member's page (`useOpenMember`).
 */
export default function AppLayout() {
  // What `openHref` compares a link against outside a component (#3723).
  useTrackCurrentPathname();
  useEndBackworkUpload();
  const { status, chapterId, isChapterResolving } = useAuthSession();
  const pathname = usePathname();
  const params = useGlobalSearchParams<Record<string, string | string[]>>();
  const address = screenAddress(pathname, params);
  const landingOn = params[LANDING_THEN_PARAM];

  const destination = resolveAuthGate({
    status,
    chapterId,
    isChapterResolving,
  });

  // A link opened while signed out waits for the sign-in. A member signed out
  // here (a sign-out, or a session the server ended) leaves nothing for
  // whoever signs in next: not the screen they were on, nor a link kept before.
  const signedInHere = useRef(false);
  useEffect(() => {
    if (status === "authenticated") signedInHere.current = true;
    if (destination !== "sign-in") return;
    if (signedInHere.current) clearPendingLink();
    else if (!isBeforeAppPath(pathname)) rememberPendingLink(address);
  }, [status, destination, pathname, address]);
  // Once it is open signed in, a kept link has been delivered. One that lands
  // on Chat home carrying its page (`landInApp`) is delivered as surely as on
  // the page itself, so a detour the gate takes first (the Terms) never
  // leaves it kept.
  useEffect(() => {
    if (status !== "authenticated") return;
    const kept = peekPendingLink();
    if (kept && (kept === address || kept === landingOn)) clearPendingLink();
  }, [status, address, landingOn]);

  if (destination === "hold") {
    return null;
  }

  if (destination === "sign-in") {
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  }

  return (
    <StatusMarksProvider>
      <FrappUi over={<StatusLayer />}>
        <FrappShell>
          <AppGate>
            <Stack
              screenOptions={NEW_FRAPP_SCREEN}
              screenLayout={frappStackScreenLayout}
              screenListeners={swipeBackListeners}
            >
              <Stack.Screen name="channel" options={channelScreenOptions} />
              <Stack.Screen name="resources" getId={resourcesScreenId} />
            </Stack>
            <WhatsNewHost />
            <RatingHost />
            <PagesAhead />
          </AppGate>
        </FrappShell>
        {/* A Backwork upload goes on reading its files on any screen. */}
        <BackworkReaderPage />
        {/* Frapp's own dialog for questions (#7947), over every screen. */}
        <AskHost />
      </FrappUi>
    </StatusMarksProvider>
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
