import { useEffect, useRef } from "react";
import * as Linking from "expo-linking";
import {
  consumeRememberedInviteToken,
  inviteKeptThroughSignOut,
  peekInviteTokenFromLink,
  peekRememberedInviteToken,
  rememberInviteToken,
  takeInviteTokenFromLink,
  wentInAtInvite,
} from "@/lib/onboarding/invite-token";
import { useAuthGateDestination } from "@/lib/onboarding/use-auth-gate";

/**
 * The invite on the screen (`InviteFlow`) has it in hand, so that it opens once
 * and is asked about until it is answered.
 */
export function useInviteInHand(token: string): void {
  useLaunchLinkHandled(token);
  useForgottenOnLeaving(token);
}

/**
 * The link that opened the app is handled once it has landed here: `useURL`
 * keeps answering with it for as long as the app runs, and would bring this
 * invite back after it is joined or declined.
 */
function useLaunchLinkHandled(token: string) {
  const launchUrl = Linking.useURL();
  useEffect(() => {
    if (peekInviteTokenFromLink(launchUrl) === token) {
      takeInviteTokenFromLink(launchUrl);
    }
  }, [launchUrl, token]);
}

/**
 * However this closes, the invite is done with, and nothing opens it again now
 * or on the next launch. Except one that someone has gone into, whose sign-in
 * may have left the app; one kept through a sign-out to come back to (#5775);
 * and one the Terms took the place of, which `useMemberInviteHandoff` brings
 * back once they are agreed to.
 */
function useForgottenOnLeaving(token: string) {
  const owesTerms = useAuthGateDestination() === "terms";
  const forTerms = useRef(owesTerms);
  useEffect(() => {
    forTerms.current = owesTerms;
  }, [owesTerms]);
  useEffect(
    () => () => {
      if (forTerms.current) {
        if (peekRememberedInviteToken() !== token) rememberInviteToken(token);
      } else if (
        peekRememberedInviteToken() === token &&
        !wentInAtInvite(token) &&
        !inviteKeptThroughSignOut()
      ) {
        consumeRememberedInviteToken();
      }
    },
    [token],
  );
}
