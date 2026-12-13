import { useEffect } from "react";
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
import { FrappFonts } from "../../fonts";
import { frappStackScreenLayout } from "../../root/frapp-error";
import { FrappUi } from "../../ui/provider";
import { JoinHolding } from "./join-frame";
import {
  CHOOSE_CHAPTER_PATH,
  FOUND_FLOW_PATH,
  WELCOME_FLOW_PATH,
} from "./join-paths";
import { useJoinPreview } from "./join-preview";

/** Today's screens these hand back to, when the new Frapp isn't on. */
const TODAY_JOIN = "/join";
const TODAY_WELCOME = "/welcome";
const TODAY_CREATE_CHAPTER = "/create-chapter";
const TODAY_CHAPTER_PICKER = "/chapter-picker";

/** Where today's app takes a visit to `pathname`. */
export function todayPathFor(pathname: string, token: string | null): string {
  if (pathname === WELCOME_FLOW_PATH) return TODAY_WELCOME;
  if (pathname === FOUND_FLOW_PATH) return TODAY_CREATE_CHAPTER;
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
  const preview = useJoinPreview();
  const token = inviteFromParams(params);

  useEffect(() => {
    if (preview === "today") router.replace(todayPathFor(pathname, token));
  }, [preview, pathname, token, router]);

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
      </FrappUi>
    </FrappFonts>
  );
}
