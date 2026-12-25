import { color } from "@repo/theme/phone";
import { LANDING_PARAM } from "./places";

/**
 * Every new route is a screen in one native stack, so a pushed screen goes
 * back by the platform's own gesture (the edge swipe on iOS, the back
 * gesture or button on Android) as well as by its header's arrow (#6446). The
 * screens draw their own headers.
 */
export const NEW_FRAPP_SCREEN = {
  headerShown: false,
  gestureEnabled: true,
  contentStyle: { backgroundColor: color.ground },
} as const;

/**
 * A channel slides in, except the launch jump to the last channel, which
 * lands with no slide (`landing`, `chat/launch-channel.ts`), so launch reads
 * as opening in the channel rather than the list showing and a channel
 * sliding over it (owner, 2026-11-07; #7153).
 */
export function channelScreenOptions({
  route,
}: {
  route: { params?: object };
}): { animation: "none" | "default" } {
  const params = route.params as Record<string, unknown> | undefined;
  return { animation: params?.[LANDING_PARAM] === "1" ? "none" : "default" };
}
