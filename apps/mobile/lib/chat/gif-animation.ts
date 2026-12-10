import * as Sentry from "@sentry/react-native";

/**
 * A GIF's play or pause the native side refused (FRAPP-MOBILE-14). The call
 * looks the view up by tag on the main thread, so a row the list unmounted
 * or recycled since then rejects with "ViewNotFound: Unable to find the
 * 'ImageView' view": there is nothing left to play or pause, and that one is
 * dropped. Anything else is reported, since the GIF may now disagree with
 * its badge. Shared by today's phone chat and the new look's (#7570).
 */
export function reportGifAnimationError(error: unknown) {
  if (error instanceof Error && error.message.includes("ViewNotFound")) return;
  Sentry.captureException(error, {
    level: "warning",
    fingerprint: ["expo-image", "gif-animation"],
  });
}
