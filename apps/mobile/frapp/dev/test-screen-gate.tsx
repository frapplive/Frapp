import type { ReactNode } from "react";
import { Redirect } from "expo-router";
import { HOME_PATH } from "../shell/places";

/**
 * A test screen's route (#8191): its screen on a build for development, and
 * home on every other, where a member could otherwise reach it by its
 * address.
 */
export function TestScreenGate({ children }: { children: ReactNode }) {
  return __DEV__ ? <>{children}</> : <Redirect href={HOME_PATH} />;
}
