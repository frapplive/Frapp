import type { ReactNode } from "react";
import { Redirect } from "expo-router";
import { HOME_PATH } from "../shell/places";
import { useTestScreensAllowed } from "./ring-proof";

/**
 * A test screen's route (#8191): its screen for a build for development or
 * the ring proof's tester, and home for every other member, who could
 * otherwise reach it by its address. Nothing while the account loads.
 */
export function TestScreenGate({ children }: { children: ReactNode }) {
  const allowed = useTestScreensAllowed();
  if (allowed === null) return null;
  return allowed ? <>{children}</> : <Redirect href={HOME_PATH} />;
}
