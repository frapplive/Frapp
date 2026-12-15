import { useEffect } from "react";
import { Stack, useRouter, type ErrorBoundaryProps } from "expo-router";
import { useNewFrappPreview } from "@repo/hooks";
import { FrappFonts } from "@/frapp/fonts";
import { AppGate } from "@/frapp/gate/app-gate";
import {
  phoneNewFrappOf,
  useNewFrappMemory,
  useRememberPreviewAnswer,
} from "@/frapp/onboarding/join/new-frapp-memory";
import {
  FrappLayoutError,
  frappStackScreenLayout,
} from "@/frapp/root/frapp-error";
import { LoadingScreen } from "@/frapp/shell/loading-screen";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { NewFrappNotice } from "@/frapp/shell/new-frapp-notice";
import { RESOURCES_FOLDER_PARAM } from "@/frapp/shell/places";
import { StatusLayer, StatusMarksProvider } from "@/frapp/shell/status-marks";
import { NEW_FRAPP_SCREEN, channelScreenOptions } from "@/frapp/shell/stack";
import { WhatsNewHost } from "@/frapp/shell/whats-new-host";
import { AskHost } from "@/frapp/ui/ask-host";
import { FrappUi } from "@/frapp/ui/provider";

/**
 * The stack opens on the tabs, so a link straight to a pushed screen
 * (`/x/notifications`) still has the tabs under it to go back to.
 */
export const unstable_settings = { anchor: "(tabs)" };

/**
 * The new Frapp's routes on the phone (UI cutover, #6440; `spec/ui/cutover.md`).
 * Under `(app)`, so the auth gate covers them. Only an account whose preview
 * switch is on stays here; anyone else, or a link followed after the switch
 * went off, goes to today's app. The API decides, not the route.
 *
 * `FrappUi` is the new tree's provider: the chapter's colour, the member's
 * accessibility settings, the new tree's own face paint, and the layer its
 * sheets, menus and dialogs draw in. `StatusMarksProvider` hands every
 * header the app's status marks (the connection, a recording, an update, a
 * vacant presidency), which each draws beside its menu; `StatusLayer` in
 * `over` carries the View as bar, and the marks while no header in front
 * draws them (`frapp/shell/status-marks.tsx`). `AppGate`
 * holds every new screen until the account may see it (`resolveAppGate`, the rule web's gate reads too).
 * What's new opens by itself inside the gate (`WhatsNewHost`, #6697), so it
 * decides nothing while the gate is still deciding, and so does the first-time
 * notice (`NewFrappNotice`, #6484), which What's new waits behind.
 *
 * Going there pops down to the tabs under this route (`dismissTo`), never
 * `<Redirect>`, which replaces this route with the tabs and so stacks a
 * second tab navigator over the first (`spec/ui/mobile/navigation.md`
 * § Going back), as `app/(app)/ask.tsx` does.
 */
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

export default function NewFrappLayout() {
  const router = useRouter();
  const preview = useNewFrappPreview();
  // Kept on the phone, so joining can open in the new Frapp before sign-in
  // (Cutover 4.2, #6560).
  useRememberPreviewAnswer(preview);
  // The account's answer, else what this phone remembers (#8023), so a
  // restart that opened here from the memory draws the new Frapp offline
  // and before the API answers. An answer of the previous look sends the
  // member back.
  const { remembered } = useNewFrappMemory();
  const look = phoneNewFrappOf(preview.data, remembered);
  const on = look === true;
  const leaving = look === false && !(preview.isPending && !preview.data);
  useEffect(() => {
    if (leaving) router.dismissTo("/");
  }, [leaving, router]);
  // Neither known yet: the still shape of a screen, in the new look
  // (3H, #7693), never a blank ground. A phone remembering the previous
  // look waits here for the account, which may have moved it over.
  if (!on && !leaving) {
    return (
      <FrappFonts>
        <FrappUi>
          <LoadingScreen />
        </FrappUi>
      </FrappFonts>
    );
  }
  if (!on) return null;
  return (
    <FrappFonts>
      <StatusMarksProvider>
        <FrappUi over={<StatusLayer />}>
          <FrappShell>
            <AppGate>
              <Stack
                screenOptions={NEW_FRAPP_SCREEN}
                screenLayout={frappStackScreenLayout}
              >
                <Stack.Screen name="channel" options={channelScreenOptions} />
                <Stack.Screen name="resources" getId={resourcesScreenId} />
              </Stack>
              <NewFrappNotice />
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
