import { Redirect, usePathname } from "expo-router";
import { useAuthGateDestination } from "@/lib/onboarding/use-auth-gate";
import { peekPendingCheckIn } from "@/lib/events/pending-check-in";
import {
  DELIBERATE_NEW_FRAPP_PATHS,
  FOUND_FLOW_PATH,
  JOIN_FLOW_PATH,
  SIGN_IN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
  isBidFlowPath,
  isJoinFlowPath,
} from "@/frapp/onboarding/join/join-paths";
import { JoinLayout } from "@/frapp/onboarding/join/join-layout";
import { landingThenPath } from "@/frapp/shell/land-in-app";
import { HOME_PATH, eventPath } from "@/frapp/shell/places";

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
 * signed-out ones: sign-in, the Terms prompt, joining and its welcome, a
 * bid, founding a chapter, the chapter list and Welcome back, all in the
 * new look's frame (`JoinLayout`), outside the shell and its gate.
 *
 * Join and the welcome are *routed to* from `resolveAuthGate` once
 * `GET /v1/chapters` is in, not merely reachable. Founding, the chapter list
 * and Welcome back are deliberate destinations every answer lets stand
 * (`DELIBERATE_NEW_FRAPP_PATHS`): founding flips the membership count under
 * the founder, and the others are reached on purpose. Join and welcome are
 * *not* on that list: once onboarding is marked complete, staying on the
 * welcome would strand them (the #957 finding). Joining handles a member's
 * invite itself ("Open <chapter>"), and a bid's yes plays its welcome on the
 * bid's own route.
 *
 * While the gate is still reading (`hold`), whatever is open stays mounted
 * under a cover. Unmounting it would drop the route and its params: signing
 * in on a bid's link came back without the bid (#8621).
 */
export default function AuthLayout() {
  const pathname = usePathname();
  const destination = useAuthGateDestination();
  const deliberate = DELIBERATE_NEW_FRAPP_PATHS.includes(pathname);

  if (destination === "hold") {
    return <JoinLayout covered />;
  }

  if (destination === "sign-in") {
    return <JoinLayout />;
  }

  if (destination === "join") {
    // A bid's page (Cutover 4.3, #6561): a prospect signs in on it with no
    // chapter yet, and holds to accept right there.
    if (pathname === JOIN_FLOW_PATH || isBidFlowPath(pathname) || deliberate) {
      return <JoinLayout />;
    }
    return <Redirect href={JOIN_FLOW_PATH} />;
  }

  // A member who hasn't accepted the current Terms (#2302). Founding is
  // spared because Open <chapter> is the acceptance (the line under it says
  // so); nothing else in this group is.
  if (destination === "terms") {
    if (pathname === TERMS_FLOW_PATH || pathname === FOUND_FLOW_PATH) {
      return <JoinLayout />;
    }
    return <Redirect href={TERMS_FLOW_PATH} />;
  }

  // The join's arrival beat plays on `/join` after the join has landed,
  // before it goes on to `/welcome` itself.
  if (destination === "welcome") {
    if (isJoinFlowPath(pathname)) {
      return <JoinLayout />;
    }
    return <Redirect href={WELCOME_FLOW_PATH} />;
  }

  // `tabs`: joining holds a member's invite itself, and the deliberate
  // screens stand; anything else here bounces into the app.
  if (isJoinFlowPath(pathname) || deliberate) {
    return <JoinLayout />;
  }

  // A check-in link that sent a signed-out member to sign-in (#4767): open
  // its event now instead of home. Only straight from sign-in: the welcome
  // and founding end with their own navigation home, which would replace the
  // event a moment after it opened.
  const pendingCheckIn =
    pathname === SIGN_IN_FLOW_PATH ? peekPendingCheckIn() : null;
  if (pendingCheckIn) {
    // Over Chat home, so the event's Back has somewhere in Frapp to go
    // (`landInApp`).
    return (
      <Redirect href={landingThenPath(eventPath(pendingCheckIn.eventId))} />
    );
  }

  return <Redirect href={HOME_PATH} />;
}
