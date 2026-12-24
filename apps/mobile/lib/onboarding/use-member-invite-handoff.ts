import { useEffect, useRef } from "react";
import * as Linking from "expo-linking";
import { usePathname, useRouter } from "expo-router";
import { useListChapters } from "@repo/hooks";
import {
  isBeforeAppPath,
  JOIN_FLOW_PATH,
  joinFlowPath,
} from "@/frapp/start/paths";
import { useAuthSession } from "@/lib/auth-session";
import { asRoute } from "@/lib/href";
import {
  peekRememberedInviteToken,
  rememberInviteToken,
  takeInviteTokenFromLink,
} from "@/lib/onboarding/invite-token";
import { isMemberInviteMoment } from "@/lib/onboarding/member-invite";
import { useAuthGateDestination } from "@/lib/onboarding/use-auth-gate";

/**
 * Mounted app-wide (`components/app-runtime.tsx`). Brings a member's invite
 * to its house (`/join`), which offers a member Open or Join (#4341), so they
 * join in the app with the session they have.
 *
 * It takes the invite from the link that opened the app, marking that link
 * handled so joining never replays it, and remembers it; or it reads the
 * invite joining remembered across a signed-out bounce to sign-in (a member
 * who was signed out when they tapped it). The house opens once they are in
 * the app, so a member held on the Terms prompt or the welcome meets it after
 * them. A link that lands on `/join` is joining's already, so this leaves that
 * one to it. The invite stays remembered until it is joined or the member
 * backs out.
 */
export function useMemberInviteHandoff(): void {
  const destination = useAuthGateDestination();
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useAuthSession();
  const chapters = useListChapters({ enabled: status === "authenticated" });
  const chapterCount =
    chapters.isSuccess && Array.isArray(chapters.data)
      ? chapters.data.length
      : null;
  const url = Linking.useURL();
  const memberMoment = isMemberInviteMoment(destination, chapterCount);
  // The invite last sent to its house: a re-run before the push lands (a new
  // URL, a chapters refetch) doesn't push twice, and one the member swiped
  // away isn't pushed again. A link opened again sends it afresh.
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (!memberMoment) return;
    const fromLink = takeInviteTokenFromLink(url);
    if (fromLink) {
      if (fromLink !== peekRememberedInviteToken()) {
        rememberInviteToken(fromLink);
      }
      sent.current = null;
    }
    if (destination !== "tabs") return;
    const token = peekRememberedInviteToken();
    // In joining already, which holds the invite itself, and still does under
    // whatever is opened over it.
    if (pathname === JOIN_FLOW_PATH) sent.current = token;
    // On the way in still: the `(auth)` layout is about to put the app in this
    // screen's place, and would put it in the invite's.
    if (isBeforeAppPath(pathname)) return;
    if (!token || sent.current === token) return;
    sent.current = token;
    router.push(asRoute(joinFlowPath(token)));
  }, [destination, memberMoment, pathname, router, url]);
}
