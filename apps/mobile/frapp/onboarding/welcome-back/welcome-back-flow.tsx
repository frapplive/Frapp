import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useWelcomeBackData } from "@repo/hooks";
import { WELCOME_BACK_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { channelPath, HOME_PATH, TABS } from "../../shell/places";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { JoinFrame } from "../join/join-frame";
import { NotificationsStep } from "../join/notifications-step";
import { House } from "../house";
import { owesSignedInCard, rememberHeldAccount } from "./welcome-back-memory";
import {
  WELCOME_BACK_TO_PARAM,
  welcomeBackReturn,
} from "./welcome-back-return";
import { WelcomeBackScreen } from "./welcome-back-screen";

/** Notifications is the one question asked here: the first of one. */
const ONLY_QUESTION = { step: 1, of: 1 } as const;

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

/** How Continue lands: with the tabs under the page it opens. */
const LANDS_OVER_TABS = { withAnchor: true } as const;

/**
 * Back on a new phone (Cutover 4.6, #6564; the "Jordan, new phone" lane of
 * `O-Paths`, 3 to 5), served at `/welcome-back`, where the new Frapp's
 * gate sends a member whose account this phone has never held
 * (`welcomeBackDecision`): Welcome back, then 4.2's Notifications step
 * (each phone asks for itself; it finishes nothing, since this member
 * finished joining long ago), then the chapter's landing channel
 * (`landingChannelId`), where the "Signed in on this iPhone" card waits
 * once (`signed-in-card.tsx`), or the page the member was headed to when
 * the gate sent them here (`to`, `welcome-back-return.ts`). Back after a
 * long time, Catch me up opens Announcements instead, and Go to Messages
 * opens the Messages tab, as on the web.
 *
 * Leaving marks the account held on this phone, so the gate lets it in and
 * Welcome back never shows here again.
 */
export function WelcomeBackFlow() {
  const router = useRouter();
  const { status } = useAuthSession();
  const data = useWelcomeBackData();
  const params = useLocalSearchParams<{ [WELCOME_BACK_TO_PARAM]?: string }>();
  const asked = welcomeBackReturn(params[WELCOME_BACK_TO_PARAM]);
  const [step, setStep] = useState<"welcome" | "notifications">("welcome");
  const target = useRef<string>(HOME_PATH);
  const left = useRef(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  const finish = useCallback(() => {
    if (left.current) return;
    left.current = true;
    if (data.userId) {
      rememberHeldAccount(data.userId);
      owesSignedInCard(data.userId);
    }
    // Welcome back is outside the app's stack, so the landing builds that
    // stack from nothing: `withAnchor` puts the tabs under the channel (the
    // `(app)` layout's anchor), so Back goes to Chat home, not out of Frapp.
    router.replace(target.current, LANDS_OVER_TABS);
  }, [data.userId, router]);

  const onward = useCallback((to: string) => {
    target.current = to;
    setStep("notifications");
  }, []);

  if (step === "notifications") {
    return (
      <NotificationsStep
        step={ONLY_QUESTION.step}
        of={ONLY_QUESTION.of}
        finishes={false}
        onDone={finish}
      />
    );
  }

  if (!data.ready) {
    const title = WELCOME_BACK_WORDS.title(null);
    return (
      <JoinFrame
        label={title}
        heading={
          <Skeleton label={title}>
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" />
          </Skeleton>
        }
        house={(width) => <House state="blueprint" width={width * 0.8} />}
        panel={null}
      />
    );
  }

  return (
    <WelcomeBackScreen
      chapter={data.chapter}
      name={data.name}
      houseInput={data.houseInput}
      chips={data.chips}
      away={data.away}
      rows={data.rows}
      onContinue={() =>
        onward(
          asked ?? (data.landingId ? channelPath(data.landingId) : HOME_PATH),
        )
      }
      onCatchUp={() =>
        onward(
          data.announcementsId ? channelPath(data.announcementsId) : HOME_PATH,
        )
      }
      onSkip={() => onward(TABS.messages.path)}
    />
  );
}
