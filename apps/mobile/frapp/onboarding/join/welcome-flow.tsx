import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import {
  finishesOnboarding,
  joinFirstName,
  joinStepsFor,
  nextJoinStep,
  useCurrentUser,
  useFrontDoorPending,
  useMarkFrontDoorSeen,
  type JoinStep,
} from "@repo/hooks";
import { currentUserIdOf } from "@repo/hooks/use-user";
import { useAuthSession } from "@/lib/auth-session";
import { HOME_PATH } from "../../shell/places";
import { JOIN_WORDS } from "@repo/validation";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { FrontDoor } from "./front-door";
import { endJoinFlow } from "./join-preview";
import { NotificationsStep } from "./notifications-step";
import { StepFrame } from "./step-frame";
import { rememberHeldAccount } from "../welcome-back/welcome-back-memory";
import { YourRoom } from "./your-room";

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

/** The questions among the steps, for the dashes over each. */
function questionsOf(steps: readonly JoinStep[]): JoinStep[] {
  return steps.filter(
    (step) => step === "your-room" || step === "notifications",
  );
}

/**
 * Right after joining, on the phone (Cutover 4.2, #6560): Your room, then
 * Notifications, then the front door once per person, then the chapter's
 * channel. Web's `welcome-page.tsx`, on the same steps (`joinStepsFor`):
 * the phone adds Notifications, which is its last question, so leaving it
 * marks onboarding done (#5815). Served at `/x/welcome`, where the gate
 * sends an account that hasn't finished joining, so a member who left
 * halfway comes back here. Replaces today's `/welcome` for a previewer.
 *
 * A yes to a bid walks the same steps on its own route (Cutover 4.3,
 * #6561): it passes the name from the rush sign-up (`prefillName`) and ends
 * in the class's channel instead of home (`onChapter`).
 */
export function WelcomeFlow({
  prefillName = null,
  onChapter,
}: {
  /** The name Your room starts from when the account has none. */
  prefillName?: string | null;
  /** Where the flow ends; home when left out. */
  onChapter?: () => void;
} = {}) {
  const router = useRouter();
  const { status } = useAuthSession();
  const me = useCurrentUser({ enabled: status === "authenticated" });
  const frontDoorPending = useFrontDoorPending({
    enabled: status === "authenticated",
  });
  const markSeen = useMarkFrontDoorSeen();
  const [step, setStep] = useState<JoinStep>("your-room");

  // Joined on this phone: it holds the account now, so Welcome back (#6564)
  // never follows joining's own welcome.
  const userId = currentUserIdOf(me.data);
  useEffect(() => {
    if (userId) rememberHeldAccount(userId);
  }, [userId]);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);


  // Decided once the account has answered; a door already walked through
  // is never shown again (on any device, in any chapter).
  const steps = useMemo(
    () =>
      frontDoorPending === undefined
        ? null
        : joinStepsFor({ platform: "phone", frontDoorPending }),
    [frontDoorPending],
  );

  const goTo = useCallback(
    (next: JoinStep) => {
      if (next === "chapter") {
        if (onChapter) {
          onChapter();
          return;
        }
        endJoinFlow();
        router.replace(HOME_PATH);
        return;
      }
      setStep(next);
    },
    [onChapter, router],
  );

  const onOpen = useCallback(() => markSeen.mutate(), [markSeen]);
  const onInside = useCallback(() => {
    if (steps) goTo(nextJoinStep(steps, "front-door"));
  }, [goTo, steps]);

  // The account not read yet: the still shape of the first question, never
  // a guess at what follows it.
  if (!steps) {
    const first = questionsOf(
      joinStepsFor({ platform: "phone", frontDoorPending: false }),
    );
    return (
      <StepFrame
        step={1}
        of={first.length}
        title={JOIN_WORDS.roomTitle}
        foot={null}
      >
        <Skeleton label={JOIN_WORDS.roomTitle}>
          <SkeletonLine width="long" />
        </Skeleton>
      </StepFrame>
    );
  }

  const user = me.data as
    { display_name?: string | null; avatar_url?: string | null } | undefined;
  const questions = questionsOf(steps);
  const number = (each: JoinStep) => questions.indexOf(each) + 1;

  if (step === "front-door") {
    return (
      <FrontDoor
        firstName={joinFirstName(user?.display_name)}
        face={{
          name: user?.display_name ?? null,
          photo: user?.avatar_url ?? null,
        }}
        onOpen={onOpen}
        onInside={onInside}
      />
    );
  }
  if (step === "notifications") {
    return (
      <NotificationsStep
        step={number("notifications")}
        of={questions.length}
        finishes={finishesOnboarding(steps, "notifications")}
        onDone={() => goTo(nextJoinStep(steps, "notifications"))}
      />
    );
  }
  return (
    <YourRoom
      step={number("your-room")}
      of={questions.length}
      finishes={finishesOnboarding(steps, "your-room")}
      prefillName={prefillName}
      onDone={() => goTo(nextJoinStep(steps, "your-room"))}
    />
  );
}
