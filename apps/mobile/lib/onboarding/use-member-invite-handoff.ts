import { useEffect, useRef } from "react";
import * as Linking from "expo-linking";
import { usePathname, useRouter } from "expo-router";
import { useListChapters } from "@repo/hooks";
import {
  isJoinFlowPath,
  joinFlowPath,
} from "@/frapp/onboarding/join/join-paths";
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
 * to joining (`/join`), whose card offers a member Open or Join (#4341), so
 * they join in the app with the session they have.
 *
 * It takes the invite from the link that opened the app, marking that link
 * handled so s02 never replays it, and remembers it; or it reads the invite
 * s02 remembered across a signed-out bounce to sign-in (a member who was
 * signed out when they tapped it). The card opens once the gate reaches the
 * tabs, so a member held on the Terms prompt or the welcome meets it after
 * them. A link that lands on `/join` is joining's already, so this leaves
 * that one to it. The invite stays remembered until the card joins it or
 * the member backs out.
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
  // The invite last sent to the card: a re-run before the push lands (a new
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
    // In the join flow already (Cutover 4.2, #6560), which holds the
    // invite itself.
    if (isJoinFlowPath(pathname)) return;
    const token = peekRememberedInviteToken();
    if (!token || sent.current === token) return;
    sent.current = token;
    router.push(asRoute(joinFlowPath(token)));
  }, [destination, memberMoment, pathname, router, url]);
}
