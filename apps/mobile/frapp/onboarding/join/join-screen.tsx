import { useGlobalSearchParams } from "expo-router";
import {
  inviteFromParams,
  type InviteParams,
} from "@/lib/onboarding/invite-token";
import { FindChapter } from "../find/find-chapter";
import { InviteFlow } from "./invite-flow";

/**
 * `/join` on the phone (Cutover 4.2, #6560): an invite's house when the
 * link carries one, otherwise Find your chapter, for an account with no
 * chapter (or one here for another). Keyed by the invite, so opening another link
 * starts its house fresh. Web's `join-page.tsx`.
 */
export function JoinScreen() {
  const params = useGlobalSearchParams<InviteParams>();
  const token = inviteFromParams(params);
  return token ? <InviteFlow key={token} token={token} /> : <FindChapter />;
}
