import { color } from "../theme";

/**
 * Every new route is a screen in one native stack, so a pushed screen goes
 * back by the platform's own gesture (the edge swipe on iOS, the back
 * gesture or button on Android) as well as by its header's arrow (P7.1,
 * #6446). The screens draw their own headers.
 */
export const NEW_FRAPP_SCREEN = {
  headerShown: false,
  gestureEnabled: true,
  contentStyle: { backgroundColor: color.ground },
} as const;
