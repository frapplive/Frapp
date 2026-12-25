import { Redirect, useLocalSearchParams } from "expo-router";
import { FindFlow } from "@/frapp/start/find/find-flow";
import { InviteFlow } from "@/frapp/start/invite/invite-flow";
import { joinFlowPath } from "@/frapp/start/paths";
import {
  inviteFromParams,
  type InviteParams,
  useRememberedInviteToken,
} from "@/lib/onboarding/invite-token";

/**
 * `/join`: an invite's own house, or Find your chapter for someone without one.
 *
 * An invite the phone still remembers opens here too: whoever signed in at its
 * house, and lost the app on the way, belongs back in its room and not at a
 * search. Its address has the invite in it, so joining, which forgets the
 * invite, leaves the screen it is on. Keyed by the invite, so another link
 * starts afresh. It is this screen's own address that says so, and not the one
 * in front: a chat opened over it takes nothing from it.
 */
export default function NewFrappJoin() {
  const token = inviteFromParams(useLocalSearchParams<InviteParams>());
  const remembered = useRememberedInviteToken();
  if (token) return <InviteFlow key={token} token={token} />;
  if (remembered) return <Redirect href={joinFlowPath(remembered)} />;
  return <FindFlow />;
}
