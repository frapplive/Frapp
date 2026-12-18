"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  finishesOnboarding,
  isNameOnlyVisit,
  joinFirstName,
  joinStepsFor,
  NAME_ONLY_PARAM,
  nextJoinStep,
  useChapterAccent,
  useCurrentUser,
  useFrontDoorPending,
  useMarkFrontDoorSeen,
  type JoinStep,
} from "@repo/hooks";
import { currentUserIdOf } from "@repo/hooks/use-user";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { JOIN_WORDS, type NameParts } from "@repo/validation";
import { CHAT_PATH } from "../../shell/pages";
import { Pane } from "../../ui/pane";
import { Window } from "../../ui/window";
import { FrontDoor } from "./front-door";
import { YourRoom } from "./your-room";
import { rememberHeldAccount } from "../welcome-back/welcome-back-memory";

/**
 * Right after joining, on the web (Cutover 4.2, #6560): Your room, then the
 * front door once per person, then the chapter's channel. The steps are
 * `joinStepsFor` in `@repo/hooks`, the phone's too: the web asks no
 * notifications question, as today's web welcome never has, so Your room
 * is its last question and finishes onboarding. Served at `/welcome`, where
 * the gate sends an account that hasn't finished joining, so a member who
 * left halfway comes back here. A member already set up who owes only
 * their real first and last name (#8209) is sent to `/welcome?only=name`:
 * Your room alone, then the chapter.
 */
export function WelcomePage() {
  const only = useSearchParams().get(NAME_ONLY_PARAM);
  return <WelcomeSteps nameOnly={isNameOnlyVisit(only)} />;
}

/**
 * Your room, the door and then the chapter: `/welcome`'s steps, and the
 * same steps after a yes to a bid (Cutover 4.3, #6561), which ends in the
 * class's own channel (`finishPath`) and fills the name from the rush
 * sign-up (`prefill`).
 */
export function WelcomeSteps({
  finishPath = CHAT_PATH,
  prefill = null,
  nameOnly = false,
}: {
  /** Where the last step goes: the chapter's channel by default. */
  finishPath?: string;
  /** A name to offer when sign-in carried none (`offeredName`). */
  prefill?: NameParts | null;
  /** Your room alone, for a member who owes only their real name. */
  nameOnly?: boolean;
} = {}) {
  const router = useRouter();
  const me = useCurrentUser();
  const frontDoorPending = useFrontDoorPending();
  const markSeen = useMarkFrontDoorSeen();
  const accent = useChapterAccent();
  const [step, setStep] = useState<JoinStep>("your-room");

  // Joined in this browser: it holds the account now, so Welcome back
  // (#6564) never follows joining's own welcome.
  const userId = currentUserIdOf(me.data);
  // A name-only visit is a member already set up, perhaps on a new device:
  // Welcome back is still theirs to see, so this visit doesn't count.
  useEffect(() => {
    if (userId && !nameOnly) rememberHeldAccount(userId);
  }, [userId, nameOnly]);

  // Decided once the account has answered; a door already walked through
  // is never shown again (on any device, in any chapter).
  const steps = useMemo(
    () =>
      frontDoorPending === undefined
        ? null
        : joinStepsFor({ platform: "web", frontDoorPending, nameOnly }),
    [frontDoorPending, nameOnly],
  );

  const goTo = useCallback(
    (next: JoinStep) => {
      if (next === "chapter") {
        router.replace(finishPath);
        return;
      }
      setStep(next);
    },
    [finishPath, router],
  );

  const user = me.data as
    { display_name?: string | null; avatar_url?: string | null } | undefined;
  const style = accent
    ? (chapterAccentVars(accent) as CSSProperties)
    : undefined;

  if (!steps) return <Window accent={style}>{null}</Window>;

  if (step === "front-door") {
    return (
      <Window accent={style}>
        <FrontDoor
          firstName={joinFirstName(user?.display_name)}
          face={{
            name: user?.display_name ?? null,
            photo: user?.avatar_url ?? null,
          }}
          onOpen={() => markSeen.mutate()}
          onInside={() => goTo(nextJoinStep(steps, "front-door"))}
        />
      </Window>
    );
  }

  return (
    <Window accent={style} className="fr:items-center fr:justify-center">
      <Pane
        aria-label={JOIN_WORDS.roomTitle}
        className="fr:max-h-full fr:w-dialog-wide fr:max-w-full fr:flex-none fr:overflow-y-auto fr:p-7"
      >
        <YourRoom
          prefill={prefill}
          finishes={finishesOnboarding(steps, "your-room")}
          onDone={() => goTo(nextJoinStep(steps, "your-room"))}
        />
      </Pane>
    </Window>
  );
}
