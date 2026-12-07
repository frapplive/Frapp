import * as Updates from "expo-updates";
import {
  LAUNCH_BACKGROUND,
  reloadScreenEmblem,
} from "@/lib/launch/launch-look";

/**
 * The one way this app restarts into a downloaded over-the-air update, for
 * both who do it: the resume rule (`resume-updates.ts`) and a press on
 * Restart to update (`update-ready.ts`, #7103).
 */

/**
 * The screen a reload shows until the app draws again: the launch logo's
 * emblem on its background, with no spinner, so an update reload reads as the
 * app opening, and the launch logo the new code draws first takes over from
 * it with nothing to see (#5449, `lib/launch/launch-look.ts`). It was the
 * app's bare surface token until then (#4392); it matches the native splash
 * now, and both follow the splash when the next `expo.version` bump moves it
 * to the token.
 */
function reloadScreen() {
  const image = reloadScreenEmblem();
  return {
    backgroundColor: LAUNCH_BACKGROUND,
    ...(image ? { image, imageResizeMode: "contain" as const } : {}),
    spinner: { enabled: false },
    fade: true,
  };
}

/**
 * expo-updates is on for this launch: a release build, not Expo Go or
 * development, and not an emergency launch (the last update failed to start,
 * so expo-updates fell back to the store build's JavaScript).
 */
export function updatesEnabled(): boolean {
  return Updates.isEnabled && !Updates.isEmergencyLaunch;
}

/** Restart the JavaScript into the downloaded update, behind the launch screen. */
export function reloadIntoUpdate(): Promise<void> {
  return Updates.reloadAsync({ reloadScreenOptions: reloadScreen() });
}
