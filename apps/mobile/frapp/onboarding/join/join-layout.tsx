import { useEffect } from "react";
import { Linking } from "react-native";
import {
  Stack,
  useGlobalSearchParams,
  usePathname,
  useRouter,
} from "expo-router";
import {
  inviteFromParams,
  type InviteParams,
} from "@/lib/onboarding/invite-token";
import { webBidUrl } from "../bid/bid-link";
import { FrappFonts } from "../../fonts";
import { frappStackScreenLayout } from "../../root/frapp-error";
import { AskHost } from "../../ui/ask-host";
import { FrappUi } from "../../ui/provider";
import { JoinHolding } from "./join-frame";
import {
  BID_CONFIRM_PATH,
  BID_FLOW_PATH,
  CHOOSE_CHAPTER_PATH,
  FOUND_FLOW_PATH,
  latchesJoinFlow,
  SIGN_IN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_BACK_PATH,
  WELCOME_FLOW_PATH,
} from "./join-paths";
import { useJoinPreview } from "./join-preview";

/** Today's screens these hand back to, when the new Frapp isn't on. */
const TODAY_JOIN = "/join";
const TODAY_WELCOME = "/welcome";
const TODAY_CREATE_CHAPTER = "/create-chapter";
const TODAY_CHAPTER_PICKER = "/chapter-picker";
const TODAY_SIGN_IN = "/sign-in";
const TODAY_TERMS = "/terms";

/**
 * Where today's app takes a visit to `pathname`. Today's phone has no bid
 * screen (Cutover 4.3, #6561): a bid's page and the paper bid's confirm
 * open on the web instead, and the app goes to its start.
 */
export function todayPathFor(pathname: string, token: string | null): string {
  if (pathname === BID_FLOW_PATH || pathname === BID_CONFIRM_PATH) return "/";
  // Today's app has no Welcome back: straight in.
  if (pathname === WELCOME_BACK_PATH) return "/";
  if (pathname === WELCOME_FLOW_PATH) return TODAY_WELCOME;
  if (pathname === FOUND_FLOW_PATH) return TODAY_CREATE_CHAPTER;
  // Sign-in and the Terms prompt (Cutover 4.6, #6564): today's own.
  if (pathname === SIGN_IN_FLOW_PATH) return TODAY_SIGN_IN;
  if (pathname === TERMS_FLOW_PATH) return TODAY_TERMS;
  if (pathname === CHOOSE_CHAPTER_PATH) return TODAY_CHAPTER_PICKER;
  return token
    ? `${TODAY_JOIN}?token=${encodeURIComponent(token)}`
    : TODAY_JOIN;
}

/**
 * Joining's layout on the phone (Cutover 4.2, #6560;
 * `app/(auth)/(frapp)/x/_layout.tsx`): the new tree's fonts and provider,
 * but not the new Frapp's shell or its gate, which would send a joiner with
 * no chapter straight back here. Under `(auth)`, so a signed-out invite
 * visit reaches it as today's join does.
 *
 * The preview switch still decides (`useJoinPreview`): a visit here while
 * the new Frapp isn't on goes to today's join or welcome, the invite kept.
 * Until that is known it draws the house's quiet outline, never a guess.
 */
export function JoinLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams<InviteParams>();
  const preview = useJoinPreview({ latch: latchesJoinFlow(pathname) });
  const token = inviteFromParams(params);
  const bidToken = typeof params.token === "string" ? params.token : null;

  useEffect(() => {
    if (preview !== "today") return;
    if (pathname === BID_FLOW_PATH || pathname === BID_CONFIRM_PATH) {
      void Linking.openURL(
        webBidUrl(pathname === BID_FLOW_PATH ? "bid" : "confirm", bidToken),
      ).catch(() => undefined);
    }
    router.replace(todayPathFor(pathname, token));
  }, [preview, pathname, token, bidToken, router]);

  return (
    <FrappFonts>
      <FrappUi>
        {preview === "new" ? (
          <Stack
            screenOptions={{ headerShown: false, animation: "fade" }}
            screenLayout={frappStackScreenLayout}
          />
        ) : (
          <JoinHolding />
        )}
        <AskHost />
      </FrappUi>
    </FrappFonts>
  );
}
