import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";
import {
  isBeforeAppPath,
  JOIN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
} from "@/frapp/start/paths";
import { useAuthGateDestination } from "./use-auth-gate";

/** What an account still owes before the app, and the screen that asks. */
const OWED: Partial<Record<ReturnType<typeof useAuthGateDestination>, string>> =
  {
    join: JOIN_FLOW_PATH,
    terms: TERMS_FLOW_PATH,
    welcome: WELCOME_FLOW_PATH,
  };

/**
 * Walks a member who is already inside `(app)` onto joining or the welcome,
 * or onto the Terms prompt, so `has_completed_onboarding === false` never
 * paints the tabs (#958) and a member who hasn't accepted the current Terms
 * can't keep posting (#2302). The app's own gate (`frapp/gate/app-gate.tsx`)
 * holds every screen until the same answers are in.
 *
 * The screens before the app send an account on themselves, and say which may
 * stand (`app/(auth)/_layout.tsx`). Moving it from here too would race that,
 * and take whoever signed in from a council's scan off it again (#8909).
 */
export function useOnboardingRedirect(): void {
  const destination = useAuthGateDestination();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const owed = OWED[destination];
    if (owed && !isBeforeAppPath(pathname)) router.replace(owed);
  }, [destination, pathname, router]);
}
