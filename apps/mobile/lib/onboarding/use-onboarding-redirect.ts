import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";
import {
  CHOOSE_CHAPTER_PATH,
  COUNCIL_CHECK_IN_FLOW_PATH,
  FOUND_FLOW_PATH,
  isJoinFlowPath,
  JOIN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
} from "@/frapp/onboarding/join/join-paths";
import { useAuthGateDestination } from "./use-auth-gate";

/**
 * Walks a member who is already inside `(app)` onto joining or the welcome,
 * or onto the Terms prompt, so `has_completed_onboarding === false` never
 * paints the tabs (#958) and a member who hasn't accepted the current Terms
 * can't keep posting (#2302). The app's own gate (`frapp/gate/app-gate.tsx`)
 * holds every screen until the same answers are in.
 *
 * The Terms prompt spares founding (`/found`, Cutover 4.4, #6562), whose
 * Open <chapter> records the acceptance. Founding flips the membership
 * count mid-flow, so join spares it too, and the chapter list (`/chapters`).
 * Joining's arrival beat plays on `/join` once the join has landed, so it
 * counts as the welcome too. A council's scan waits for none of them (#8909).
 */
export function useOnboardingRedirect(): void {
  const destination = useAuthGateDestination();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (pathname === COUNCIL_CHECK_IN_FLOW_PATH) return;
    if (
      destination === "join" &&
      pathname !== JOIN_FLOW_PATH &&
      pathname !== FOUND_FLOW_PATH &&
      pathname !== CHOOSE_CHAPTER_PATH
    ) {
      router.replace(JOIN_FLOW_PATH);
      return;
    }
    if (
      destination === "terms" &&
      pathname !== TERMS_FLOW_PATH &&
      pathname !== FOUND_FLOW_PATH
    ) {
      router.replace(TERMS_FLOW_PATH);
      return;
    }
    if (destination === "welcome" && !isJoinFlowPath(pathname)) {
      router.replace(WELCOME_FLOW_PATH);
    }
  }, [destination, pathname, router]);
}
