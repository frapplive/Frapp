"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  accessibleChaptersQuery,
  isUnderRoute,
  useFrappClient,
} from "@repo/hooks";
import { describeOAuthReturnError } from "@repo/hooks/auth-error-copy";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { timing } from "@repo/theme/tokens";
import { START_WORDS } from "@repo/validation";
import { resolveRedirectPath } from "@/lib/auth/redirect";
import {
  SESSION_ENDED_PARAM,
  SESSION_ENDED_VALUE,
} from "@/lib/auth/rejected-session";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import {
  FOUND_PATH,
  JOIN_PATH,
  START_COUNCIL_PATH,
  WELCOME_PATH,
} from "../routes";
import { errorToast, toast } from "../ui/toast";
import { AwayProvider, type Away } from "./away";
import { SignInSteps, useWebSignIn } from "./sign-in-steps";

/**
 * Sign-in, at `/sign-in`: Frapp's house from across the street, with the ways
 * in under it. Signing in is what opens its door, so there is no "Go in"
 * (Paul, 2026-12-23: "the main view of the house should be the primary login
 * screen"). A code by email signs this tab in where it stands; Apple and
 * Google come back to `redirectTo` through `/auth/callback`.
 */
export function SignInPage() {
  return (
    <Suspense>
      <SigningIn />
    </Suspense>
  );
}

function SigningIn() {
  const searchParams = useSearchParams();
  const redirectTo = resolveRedirectPath(searchParams.get("redirectTo"));
  useArrival(
    searchParams.get("authError"),
    searchParams.get(SESSION_ENDED_PARAM) === SESSION_ENDED_VALUE,
  );
  const { away, leave } = useWayIn(redirectTo);
  const flow = useWebSignIn({
    screen: "/sign-in",
    returnTo: redirectTo,
    onSignedIn: () => void leave(),
  });
  return (
    <AwayProvider value={away}>
      <SignInSteps flow={flow} house={FRAPP_HOUSE} />
    </AwayProvider>
  );
}

/** What this visit came with: a return that failed, or a session that ended. */
function useArrival(authError: string | null, sessionEnded: boolean) {
  // Whoever signs in next starts with no kept shell (#5049).
  useEffect(() => clearShellCache(), []);
  // `/auth/callback` reported it.
  useEffect(() => {
    if (!authError) return;
    errorToast({
      line: describeOAuthReturnError({ code: authError }),
      track: "sign-in-page: auth error title",
    });
  }, [authError]);
  // Usually an account deleted on another device (`rejected-session.ts`).
  useEffect(() => {
    if (sessionEnded) toast({ line: START_WORDS.sessionEnded });
  }, [sessionEnded]);
}

/** The pages the same house is behind, which are walked to. */
const HOUSE_PATHS = [JOIN_PATH, FOUND_PATH, WELCOME_PATH, START_COUNCIL_PATH];

/**
 * Where a code or a password leads: into the room for an account with no
 * chapter, and through the door for everyone else. The app starts loading as
 * the door opens, so nobody waits on a picture; it is a whole page load, which
 * is how the app starts with the session.
 */
function useWayIn(redirectTo: string) {
  const router = useRouter();
  const client = useFrappClient();
  const queries = useQueryClient();
  const [away, setAway] = useState<Away>("no");

  async function leave() {
    setAway("leaving");
    const { pathname } = new URL(redirectTo, window.location.origin);
    if (HOUSE_PATHS.some((path) => isUnderRoute(pathname, path))) {
      router.replace(redirectTo);
      return;
    }
    const chapters = await Promise.race([
      queries.fetchQuery(accessibleChaptersQuery(client)).catch(() => null),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), timing.chapterKnown),
      ),
    ]);
    if (chapters?.length === 0) {
      router.replace(JOIN_PATH);
      return;
    }
    // Not known in time: the app's own gate sends them on.
    setAway("through");
    window.location.assign(redirectTo);
  }
  return { away, leave };
}
