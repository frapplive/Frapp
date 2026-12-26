import { color } from "@repo/theme/phone";
import { STILL_PARAM } from "./places";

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
 * A channel slides in, except one the swipe left on Chat brings back with
 * reduced motion on (`still`, `chat-tab.tsx`), which appears in place.
 */
export function channelScreenOptions({
  route,
}: {
  route: { params?: object };
}): { animation: "none" | "default" } {
  const params = route.params as Record<string, unknown> | undefined;
  return { animation: params?.[STILL_PARAM] === "1" ? "none" : "default" };
}
