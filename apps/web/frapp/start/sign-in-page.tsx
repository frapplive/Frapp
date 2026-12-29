"use client";

import { Suspense, useEffect, useEffectEvent, useState } from "react";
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
import { CHECK_IN_LINK_PATH, START_WORDS } from "@repo/validation";
import { resolveRedirectPath } from "@/lib/auth/redirect";
import {
  getLiveSessionUser,
  SESSION_ENDED_PARAM,
  SESSION_ENDED_VALUE,
} from "@/lib/auth/rejected-session";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import { useThroughTheDoor } from "../house/house";
import {
  CONNECT_PATH,
  FOUND_PATH,
  JOIN_PATH,
  START_COUNCIL_PATH,
  WELCOME_PATH,
} from "../routes";
import { usePrefetchPages } from "../shell/use-prefetch-pages";
import { errorToast, toast } from "@repo/ui/web/toast";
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
const HOUSE_PATHS = [
  JOIN_PATH,
  FOUND_PATH,
  WELCOME_PATH,
  START_COUNCIL_PATH,
  CONNECT_PATH,
];

/** The answer, or null once it has been waited for long enough. */
const soon = <T,>(answer: Promise<T>) =>
  Promise.race([
    answer.catch(() => null),
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), timing.chapterKnown),
    ),
  ]);

/**
 * Where a code or a password leads: into the room for an account with no
 * chapter, and through the door for everyone else. The app is fetched as the
 * door opens, and put together once its light fills the window: both at once
 * stopped the walk in the doorway for a quarter of a second. The house stays
 * over it until it has something to show (`HouseProvider`).
 *
 * Whoever is signed in already is sent the same way, before the ways in show.
 * The proxy does it for a page load, and never sees the browser's Back, which
 * can also bring this page back as it was left, its words put away.
 */
function useWayIn(redirectTo: string) {
  const router = useRouter();
  const client = useFrappClient();
  const queries = useQueryClient();
  const prefetch = usePrefetchPages();
  const [away, setAway] = useState<Away>("leaving");
  const inside = useThroughTheDoor();
  const [lit, setLit] = useState(false);

  const arrive = useEffectEvent((signedIn: boolean) => {
    if (signedIn) void leave();
    else setAway("no");
  });
  useEffect(() => {
    let here = true;
    // Auth's word and not the cookie's, as on `/join` (#3776).
    const ask = () =>
      void soon(getLiveSessionUser("/sign-in")).then((user) => {
        if (here) arrive(user !== null);
      });
    ask();
    const cameBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) ask();
    };
    window.addEventListener("pageshow", cameBack);
    return () => {
      here = false;
      window.removeEventListener("pageshow", cameBack);
    };
  }, []);

  async function leave() {
    setAway("leaving");
    const { pathname } = new URL(redirectTo, window.location.origin);
    if (HOUSE_PATHS.some((path) => isUnderRoute(pathname, path))) {
      router.replace(redirectTo);
      return;
    }
    // Whoever scans a council's code may be in no chapter (#8909).
    const chapters = isUnderRoute(pathname, CHECK_IN_LINK_PATH)
      ? null
      : await soon(queries.fetchQuery(accessibleChaptersQuery(client)));
    if (chapters?.length === 0) {
      router.replace(JOIN_PATH);
      return;
    }
    // Not known: the page itself, or the app's own gate, sends them on.
    setAway("through");
    prefetch([redirectTo]);
    setTimeout(() => setLit(true), timing.doorLit);
  }

  const go = useEffectEvent(() => {
    router.replace(redirectTo);
    // The app starts with the session, and with nothing kept from before it.
    router.refresh();
  });
  const goes = away === "through" && (inside || lit);
  useEffect(() => {
    if (goes) go();
  }, [goes]);
  return { away, leave };
}
