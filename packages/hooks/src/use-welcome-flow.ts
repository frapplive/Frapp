"use client";

/**
 * What is left for a member to do after joining, the same on web and the
 * phone: their name, where it was never given (they left halfway, or belong
 * to a chapter from before names were asked for), in their own chapter's room,
 * and that joining is over. An app may ask one more thing of its own after the
 * name, as the phone does about notifications.
 *
 * A subpath export (`@repo/hooks/use-welcome-flow`), like `./founding`.
 */

import { useCallback, useRef, useState } from "react";
import type { HouseView, HouseYou } from "@repo/house-scene/view";
import {
  faceInitials,
  ONBOARDING_PROFILE_ANSWERED_EVENT,
  START_WORDS,
  type AnalyticsProperties,
} from "@repo/validation";
import { readChapterBranding } from "./chapter-tab";
import { failureLine } from "./error-copy";
import { roomOfAChapter } from "./start-house";
import { useCurrentChapter } from "./use-chapters";
import type { ActionFailure } from "./use-failure-line";
import { useHouse } from "./use-house";
import type { PhotoInHand } from "./use-invite-flow";
import { useUpdateOnboarding } from "./use-members";
import { useNameStep } from "./use-name-step";

export type WelcomeStep =
  /** Nothing is said until it is known whether there is a name to ask for. */
  | "reading"
  | "name"
  /** The name is theirs: what the app has left to ask, or nothing. */
  | "named";

export function useWelcomeFlow({
  nameOnly,
  photo,
  track,
}: {
  /** For a member who has long finished joining, and owes only their name. */
  nameOnly: boolean;
  photo: PhotoInHand;
  /** Records an event, once the chapter has said that it may. */
  track: (event: string, properties: AnalyticsProperties) => void;
}) {
  const named = useNameStep();
  const [doing, setDoing] = useState(false);
  const [given, setGiven] = useState(false);
  const saving = useRef(false);

  async function give() {
    if (saving.current) return;
    saving.current = true;
    setDoing(true);
    if (await named.save()) {
      void photo.send();
      if (!nameOnly) {
        track(ONBOARDING_PROFILE_ANSWERED_EVENT, named.answered(photo.picked));
      }
      setGiven(true);
    }
    saving.current = false;
    setDoing(false);
  }

  const step: WelcomeStep = given
    ? "named"
    : named.known
      ? named.asks
        ? "name"
        : "named"
      : // An account that can't be read is said so at the name step.
        named.failure
        ? "name"
        : "reading";

  return { step, named, doing, give: () => void give() };
}

/** The room of the chapter this member is in, with its people on the wall. */
export function useOwnRoom(): (
  you: HouseYou | null,
  options?: { isIn?: boolean },
) => HouseView {
  const chapter = useCurrentChapter().data;
  const house = useHouse().data;
  const branding = readChapterBranding(chapter?.branding);
  return (you, { isIn } = {}) =>
    roomOfAChapter(
      {
        accent: chapter?.accent_color,
        name: chapter?.name,
        school: branding.school_short ?? chapter?.university,
        designation: branding.designation,
        foundedYear: branding.founded_at,
      },
      {
        // Their own frame is the one over the fire.
        people: (house?.members ?? [])
          .filter(({ id }) => id !== house?.viewer_member_id)
          .map(({ id, display_name, avatar_url }) => ({
            id,
            initials: faceInitials(display_name),
            photo: avatar_url,
          })),
        you,
        isIn,
      },
    );
}

/**
 * Joining is over, whatever was answered last. `finish` marks it so, once, and
 * answers whether it landed. Nobody goes into the app until it has: the gate
 * takes them for someone still joining, and would send them straight back.
 */
export function useFinishJoining() {
  const { mutateAsync } = useUpdateOnboarding();
  const finishing = useRef<Promise<boolean> | null>(null);
  const [finished, setFinished] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [failed, setFailed] = useState(false);
  const finish = useCallback(() => {
    if (finishing.current) return finishing.current;
    setFailure(null);
    const attempt = mutateAsync({ has_completed_onboarding: true }).then(
      () => {
        setFinished(true);
        return true;
      },
      (error: unknown) => {
        finishing.current = null;
        setFailed(true);
        setFailure({
          line: failureLine(error, START_WORDS.finishFailed),
          retry: true,
        });
        return false;
      },
    );
    finishing.current = attempt;
    return attempt;
  }, [mutateAsync]);
  return {
    finish,
    finished,
    /** Why it didn't land, for the app's error toast; null on another try. */
    failure,
    /** It has failed once, so there is a button for it from then on. */
    failed,
  };
}
