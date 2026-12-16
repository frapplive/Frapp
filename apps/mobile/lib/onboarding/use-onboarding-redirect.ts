import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";
import {
  CHOOSE_CHAPTER_PATH,
  FOUND_FLOW_PATH,
  isBidFlowPath,
  isJoinFlowPath,
  JOIN_FLOW_PATH,
  TERMS_FLOW_PATH,
} from "@/frapp/onboarding/join/join-paths";
import { useAuthGateDestination } from "./use-auth-gate";

/**
 * Walks a member who is already inside `(app)` onto s02/s03, or onto the
 * Terms prompt.
 *
 * `(app)/_layout.tsx` is frozen and only redirects to sign-in. Without this,
 * `has_completed_onboarding === false` would paint the tabs — the exact
 * unreachability #958's review called out for s03 — and a member who hasn't
 * accepted the current Terms could keep posting (#2302).
 *
 * The Terms prompt spares `/create-chapter`, which carries its own checkbox
 * and records the acceptance when it submits, and the new Frapp's founding
 * (`/x/found`, Cutover 4.4, #6562), whose Open <chapter> does the same. Both
 * flip the membership count mid-flow, so join spares them too, and the new
 * Frapp's chapter list (`/x/chapters`) beside today's picker.
 *
 * The new Frapp's joining (`/x/join`, `/x/welcome`; Cutover 4.2, #6560) is
 * where a previewer joins and is welcomed, so it counts as join and welcome:
 * its arrival beat plays on `/x/join` once the join has landed.
 */
export function useOnboardingRedirect(): void {
  const destination = useAuthGateDestination();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (
      destination === "join" &&
      pathname !== "/join" &&
      pathname !== JOIN_FLOW_PATH &&
      !isBidFlowPath(pathname) &&
      pathname !== "/create-chapter" &&
      pathname !== FOUND_FLOW_PATH &&
      pathname !== "/chapter-picker" &&
      pathname !== CHOOSE_CHAPTER_PATH
    ) {
      router.replace("/join");
      return;
    }
    if (
      destination === "terms" &&
      pathname !== "/terms" &&
      // The new Frapp's Terms prompt (Cutover 4.6, #6564), where today's
      // `/terms` hands the new look: sending it back would loop.
      pathname !== TERMS_FLOW_PATH &&
      pathname !== "/create-chapter" &&
      pathname !== FOUND_FLOW_PATH
    ) {
      router.replace("/terms");
      return;
    }
    if (
      destination === "welcome" &&
      pathname !== "/welcome" &&
      !isJoinFlowPath(pathname)
    ) {
      router.replace("/welcome");
    }
  }, [destination, pathname, router]);
}
