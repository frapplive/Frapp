import type { ReactNode } from "react";
import {
  PostHogProvider,
  type PostHogAutocaptureOptions,
} from "posthog-react-native";
import {
  PHONE_PRESS_NAME_PROP,
  PHONE_PRESS_STATE_PROP,
} from "@repo/observability";
import { mobilePostHogClient } from "./client";

/**
 * PostHog's touch capture, as the app runs it (#8313). Every lifted finger
 * becomes a press event named by the control it landed on: the kit puts the
 * control's name on it (`frapp/ui/press-name.ts`), and the press keeps only
 * that (`foldPressTarget` in `@repo/observability`).
 *
 * Only the name and held-back state props are read. The SDK's defaults also
 * read a component's text children and screen-reader label, which can hold a
 * member's name, so they are left out here, and the element list is dropped
 * in `before_send` whatever it holds.
 *
 * Screens are recorded by the app's own route recorder (`$screen` with the
 * route template), so the SDK's screen capture is off.
 *
 * The SDK keeps the first 20 named components above the finger by default
 * and drops the rest, and a kit control can sit deeper than that under its
 * own text, glass and animation wrappers: its name would be lost. The walk
 * keeps more, and `before_send` throws the list away after reading the name.
 */
export const PRESS_CAPTURE_OPTIONS: PostHogAutocaptureOptions = {
  captureTouches: true,
  captureScreens: false,
  customLabelProp: PHONE_PRESS_NAME_PROP,
  propsToCapture: [PHONE_PRESS_NAME_PROP, PHONE_PRESS_STATE_PROP],
  maxElementsCaptured: 100,
};

export function PressCapture({ children }: { children: ReactNode }) {
  const client = mobilePostHogClient();
  if (!client) return <>{children}</>;
  return (
    <PostHogProvider client={client} autocapture={PRESS_CAPTURE_OPTIONS}>
      {children}
    </PostHogProvider>
  );
}
