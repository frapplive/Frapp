import { useEffect, useState } from "react";
import { usePathname, useRouter } from "expo-router";
import { launchFromSignIn } from "@/lib/chat/last-channel";
import {
  useAuthGateDestination,
  useChoosesChapter,
} from "@/lib/onboarding/use-auth-gate";
import { peekPendingLink } from "@/lib/links/pending-link";
import { clearScanReturn, peekScanReturn } from "@/frapp/council/kept-scan";
import {
  CHOOSE_CHAPTER_PATH,
  COUNCIL_CHECK_IN_FLOW_PATH,
  DELIBERATE_START_PATHS,
  JOIN_FLOW_PATH,
  SIGN_IN_FLOW_PATH,
  TERMS_ACCEPTING_PATHS,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
  isJoinFlowPath,
} from "@/frapp/start/paths";
import { StartLayout } from "@/frapp/start/start-layout";
import { landingPath } from "@/frapp/shell/land-in-app";
import { HOME_PATH } from "@/frapp/shell/places";

/**
 * Pin the group's anchor to sign-in.
 *
 * expo-router's `sortRoutes` breaks ties on route-name *length*, so without
 * this the anchor would silently become the shortest name. The anchor is
 * what sits under a screen reached by deep link, so backing out of one
 * lands on sign-in.
 */
export const unstable_settings = {
  anchor: "sign-in",
};

/**
 * The `(auth)` group is the screens before the app, not merely the
 * signed-out ones: sign-in, the Terms prompt, joining and its welcome,
 * founding a chapter and the chapter list, over one house (`StartLayout`),
 * outside the shell and its gate.
 *
 * Join and the welcome are *routed to* from `resolveAuthGate` once
 * `GET /v1/chapters` is in, not merely reachable. Founding and the chapter
 * list are deliberate destinations every answer lets stand
 * (`DELIBERATE_START_PATHS`): founding flips the membership count under the
 * founder, and the list is reached on purpose. Join and welcome are *not* on
 * that list: once onboarding is marked complete, staying on the welcome would
 * strand them (the #957 finding). Joining handles a member's invite itself
 * ("Open <chapter>").
 *
 * The layout itself always stands, whatever the gate says: unmounting it would
 * drop the open route and its params, such as the invite someone signs in on
 * (#8621), and the house with them.
 */
export default function AuthLayout() {
  const pathname = usePathname();
  const destination = useAuthGateDestination();
  const chooses = useChoosesChapter();
  const router = useRouter();
  const scanning = pathname === COUNCIL_CHECK_IN_FLOW_PATH;
  // Signed in from a council's scan: back to it, whatever else is waiting.
  const scan =
    pathname === SIGN_IN_FLOW_PATH &&
    destination !== "hold" &&
    destination !== "sign-in"
      ? peekScanReturn()
      : null;
  useEffect(() => {
    if (scan) router.dismissTo(scan);
  }, [scan, router]);
  useEffect(() => {
    if (scanning) clearScanReturn();
  }, [scanning]);
  // Signed out on this visit: what follows is them signing in, at the house,
  // and not a member opening the app.
  const [signedOutHere, setSignedOutHere] = useState(false);
  if (destination === "sign-in" && !signedOutHere) setSignedOutHere(true);

  const to =
    destination === "hold" || scanning || scan
      ? null
      : whereTo(destination, pathname, chooses);
  const goesIn = signedOutHere && to === HOME_PATH;
  useEffect(() => {
    if (goesIn) launchFromSignIn();
  }, [goesIn]);

  // Whoever scanned a council's code, before anything else asks something.
  if (scanning) return <StartLayout />;
  if (destination === "hold" || scan) {
    return <StartLayout screen={signedOutHere ? "away" : "covered"} />;
  }
  if (to === null) return <StartLayout />;
  return (
    <StartLayout
      to={to}
      screen={signedOutHere ? "away" : "covered"}
      opens={
        signedOutHere &&
        destination === "tabs" &&
        !chooses &&
        pathname === SIGN_IN_FLOW_PATH
      }
    />
  );
}

/** Where this account belongs instead of `pathname`, or null when it may stand. */
function whereTo(
  destination: Exclude<ReturnType<typeof useAuthGateDestination>, "hold">,
  pathname: string,
  chooses: boolean,
): string | null {
  const deliberate = DELIBERATE_START_PATHS.includes(pathname);
  switch (destination) {
    case "sign-in":
      return null;

    case "join":
      return pathname === JOIN_FLOW_PATH || deliberate ? null : JOIN_FLOW_PATH;

    // A member who hasn't accepted the current Terms (#2302). Starting a
    // chapter or a council is spared because its last button is the acceptance
    // (the line by it says so); nothing else in this group is.
    case "terms":
      return pathname === TERMS_FLOW_PATH ||
        TERMS_ACCEPTING_PATHS.includes(pathname)
        ? null
        : TERMS_FLOW_PATH;

    // Joining's own last step plays on `/join`, after the join has landed.
    case "welcome":
      return isJoinFlowPath(pathname) ? null : WELCOME_FLOW_PATH;

    // Joining holds a member's invite itself, and the deliberate screens
    // stand; anything else here goes into the app.
    case "tabs": {
      if (isJoinFlowPath(pathname) || deliberate) return null;
      if (chooses) return CHOOSE_CHAPTER_PATH;
      // A link that sent a signed-out member to sign-in (#4767, #6050): open
      // it now instead of home, over Chat home when it isn't a tab, so Back
      // has somewhere in Frapp to go (`landInApp`). Only straight from
      // sign-in: the welcome and founding end with their own navigation home,
      // which would replace it a moment after it opened.
      return landingPath(
        pathname === SIGN_IN_FLOW_PATH ? peekPendingLink() : null,
      );
    }
  }
}
