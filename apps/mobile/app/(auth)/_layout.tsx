import {
  Redirect,
  Stack,
  useGlobalSearchParams,
  usePathname,
} from "expo-router";
import {
  inviteFromParams,
  type InviteParams,
} from "@/lib/onboarding/invite-token";
import { useAuthGateDestination } from "@/lib/onboarding/use-auth-gate";
import { peekPendingCheckIn } from "@/lib/events/pending-check-in";
import {
  LINK_ARRIVAL_PARAM,
  LINK_ARRIVAL_VALUE,
} from "@/lib/links/link-arrival";
import {
  DELIBERATE_NEW_FRAPP_PATHS,
  FOUND_FLOW_PATH,
  JOIN_FLOW_PATH,
  SIGN_IN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
  isBidFlowPath,
  isJoinFlowPath,
  joinFlowPath,
  latchesJoinFlow,
} from "@/frapp/onboarding/join/join-paths";
import { useJoinPreview } from "@/frapp/onboarding/join/join-preview";

/**
 * Pin the group's anchor to sign-in.
 *
 * With one screen in here this was implicit. It stopped being so when the group
 * grew to four: expo-router's `sortRoutes` breaks ties on route-name *length*,
 * so the anchor silently became `join` — the shortest name, and a stub. The
 * anchor is what sits under a screen reached by deep link, so backing out of
 * `frapp://chapter-picker` would have landed on an unbuilt screen instead of
 * sign-in. (`anchor` is this version's name for it; `initialRouteName` is still
 * read as a fallback.)
 */
export const unstable_settings = {
  anchor: "sign-in",
};

/**
 * The `(auth)` group is the pre-chapter-context stack, not merely the
 * signed-out one.
 *
 * Join (s02) and first-run (s03) are *routed to* from `resolveAuthGate` once
 * `GET /v1/chapters` is in, not merely reachable. The chapter picker stays a
 * deliberate destination from Chat home's chapter menu — it is exempt when the gate says `tabs` so
 * a finished member can still switch chapters.
 *
 * `create-chapter` (#1102 / #1084) is the first-officer wizard. Listing it
 * here is the exemption the wizard needs so a successful onboard does not yank
 * the officer off the last step. Join and welcome are *not* on this list:
 * once onboarding is marked complete, staying on s03 would strand them (the
 * #957 finding). They are allowed only while the gate destination is join /
 * welcome respectively.
 */
/**
 * Today's joining screens a previewer is handed from (Cutover 4.2, #6560):
 * the invite and the question, the second chapter's card, and the welcome.
 */
const HANDED_TO_NEW_JOIN = ["/join", "/join-another", "/welcome"];

/**
 * Today's sign-in and Terms prompt, handed to the new Frapp's (Cutover
 * 4.6, #6564) while the gate answers for them: sign-in only signed out,
 * the Terms only while they are owed. A fresh install remembers the new
 * look (#8023), so a new phone opens on the new sign-in.
 */
const HANDED_TO_NEW_AUTH: Readonly<
  Record<string, { to: string; while: string }>
> = {
  "/sign-in": { to: SIGN_IN_FLOW_PATH, while: "sign-in" },
  "/terms": { to: TERMS_FLOW_PATH, while: "terms" },
};

const DELIBERATE_AUTH_ROUTES = [
  "/chapter-picker",
  "/create-chapter",
  // An invite to another chapter, for a member who has one (#4341).
  "/join-another",
  // The new Frapp's founding and its chapter list (Cutover 4.4, #6562), on
  // the same terms as the two above.
  ...DELIBERATE_NEW_FRAPP_PATHS,
];

export default function AuthLayout() {
  const pathname = usePathname();
  const destination = useAuthGateDestination();
  const params = useGlobalSearchParams<
    InviteParams & { password?: string }
  >();
  // Joining in the new Frapp (Cutover 4.2, #6560): read only on today's
  // joining screens, which hand a previewer to it, invite and all.
  const authHandOff = HANDED_TO_NEW_AUTH[pathname];
  const handsOff =
    HANDED_TO_NEW_JOIN.includes(pathname) || authHandOff !== undefined;
  // Sign-in and the Terms prompt read the switch without latching the join
  // flow (`latchesJoinFlow`).
  const joinPreview = useJoinPreview({
    enabled: handsOff,
    latch: latchesJoinFlow(pathname),
  });

  if (destination === "hold") {
    return null;
  }

  if (authHandOff && authHandOff.while === destination) {
    if (joinPreview === "hold") return null;
    if (joinPreview === "new") {
      return (
        <Redirect
          href={
            // Today's invite card's own "Have a password?" (#5625).
            params.password === "1"
              ? { pathname: authHandOff.to, params: { password: "1" } }
              : authHandOff.to
          }
        />
      );
    }
  }

  const joinHandsOff = HANDED_TO_NEW_JOIN.includes(pathname);
  if (joinHandsOff && joinPreview === "hold") {
    return null;
  }
  if (joinHandsOff && joinPreview === "new") {
    return (
      <Redirect
        href={
          pathname === "/welcome"
            ? WELCOME_FLOW_PATH
            : joinFlowPath(inviteFromParams(params))
        }
      />
    );
  }

  if (destination === "sign-in") {
    return <Stack screenOptions={{ headerShown: false }} />;
  }

  if (destination === "join") {
    // A bid's page (Cutover 4.3, #6561): a prospect signs in on it with no
    // chapter yet, and holds to accept right there.
    if (
      pathname === "/join" ||
      pathname === JOIN_FLOW_PATH ||
      isBidFlowPath(pathname) ||
      DELIBERATE_AUTH_ROUTES.includes(pathname)
    ) {
      return <Stack screenOptions={{ headerShown: false }} />;
    }
    return <Redirect href="/join" />;
  }

  // A member who hasn't accepted the current Terms (#2302). The wizard is
  // spared because it carries its own checkbox, and the new Frapp's founding
  // because Open <chapter> is the acceptance (the line under it says so);
  // nothing else in this group is.
  if (destination === "terms") {
    if (
      pathname === "/terms" ||
      pathname === TERMS_FLOW_PATH ||
      pathname === "/create-chapter" ||
      pathname === FOUND_FLOW_PATH
    ) {
      return <Stack screenOptions={{ headerShown: false }} />;
    }
    return <Redirect href="/terms" />;
  }

  // The new join's arrival beat plays on `/x/join` after the join has
  // landed, before it goes on to `/x/welcome` itself.
  if (destination === "welcome") {
    if (pathname === "/welcome" || isJoinFlowPath(pathname)) {
      return <Stack screenOptions={{ headerShown: false }} />;
    }
    return <Redirect href="/welcome" />;
  }

  // `tabs` and an invite link, which opens on `/join`: a member's goes to the
  // second-chapter card instead of s02 (#4341). The link is marked handled by
  // `useMemberInviteHandoff`, which takes it from the same URL.
  const linkInvite = pathname === "/join" ? inviteFromParams(params) : null;
  if (linkInvite) {
    return (
      <Redirect
        href={{ pathname: "/join-another", params: { token: linkInvite } }}
      />
    );
  }

  // The new join handles a member's invite itself ("Open <chapter>"), and
  // its welcome finishes onboarding before the front door opens.
  if (isJoinFlowPath(pathname)) {
    return <Stack screenOptions={{ headerShown: false }} />;
  }

  // `tabs` — bounce out of this group unless the member opened a deliberate
  // post-auth screen. Join and welcome are *not* exempt here: once onboarding
  // is marked complete, staying on s03 would strand them (the #957 finding).
  if (DELIBERATE_AUTH_ROUTES.includes(pathname)) {
    return <Stack screenOptions={{ headerShown: false }} />;
  }

  // A check-in link that sent a signed-out member to sign-in (#4767): open it
  // now instead of home. The check-in screen clears it when it opens. Only
  // straight from sign-in: welcome and the chapter wizard end with their own
  // navigation home, which would replace the check-in a moment after it
  // opened, so a member who had either ahead scans again.
  const pendingCheckIn =
    pathname === "/sign-in" || pathname === SIGN_IN_FLOW_PATH
      ? peekPendingCheckIn()
      : null;
  if (pendingCheckIn) {
    return (
      <Redirect
        href={{
          pathname: "/check-in",
          // Only a link sends a signed-out member here, so it is marked as
          // one (#7412, `lib/links/link-handoff.ts`).
          params: {
            event: pendingCheckIn.eventId,
            t: pendingCheckIn.token,
            [LINK_ARRIVAL_PARAM]: LINK_ARRIVAL_VALUE,
          },
        }}
      />
    );
  }

  return <Redirect href="/" />;
}
