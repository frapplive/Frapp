import { useEffect, useEffectEvent, useRef } from "react";
import { Platform } from "react-native";
import * as Sentry from "@sentry/react-native";
import { usePathname } from "expo-router";
import { currentUserIdOf, useCurrentUser } from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { useScreenTaken } from "@repo/ui/phone/layer";
import { useShownToast } from "@repo/ui/phone/toast";
import { STORE_REVIEW_URLS } from "@repo/validation";
import {
  noteAsked,
  noteCrash,
  noteDayUsed,
  noteFailure,
  onMessageSent,
  openedByNotification,
  readRatingRecord,
} from "@/lib/rating/rating-record";
import {
  RATING_RULE,
  type RatingHold,
  ratingHold,
} from "@/lib/rating/rating-rule";
import { storeRating } from "@/lib/rating/store-rating";
import { useAppActive } from "@/lib/use-app-active";
import { onTouch } from "../ui/touch-timing";
import { HOME_PATH } from "./places";

/**
 * Asks the store to show its rating prompt (#9409), at a moment Frapp has
 * just done something for them: a message of theirs went out, they came back
 * to the chat list, and they have left it alone for `RATING_RULE.quietMs`.
 * Who may be asked, and how often, is `ratingHold`
 * (`spec/ui/mobile/patterns.md` § Rating prompt). It draws nothing itself.
 */
export function RatingHost() {
  return useGateOpen() ? <RatingMoments /> : null;
}

/** Sentry's answer holds for the whole process, so it is read once. */
let crashRead = false;

export function resetRatingHostForTests(): void {
  crashRead = false;
}

/** The two facts about the account the rule needs, off `GET /v1/users/me`. */
function accountOf(data: unknown): { joinedAt: number | null; team: boolean } {
  const { created_at, team_account } = (data ?? {}) as Record<string, unknown>;
  const joinedAt = Date.parse(String(created_at));
  return {
    joinedAt: Number.isNaN(joinedAt) ? null : joinedAt,
    team: team_account === true,
  };
}

function RatingMoments() {
  const active = useAppActive();
  const onList = usePathname() === HOME_PATH;
  const isTaken = useScreenTaken();
  const { data } = useCurrentUser();
  const userId = currentUserIdOf(data);
  const failed = useShownToast()?.tone === "error";

  useEffect(() => {
    if (active && userId) void noteDayUsed(userId);
  }, [active, userId]);

  useEffect(() => {
    if (failed) void noteFailure();
  }, [failed]);

  useEffect(() => {
    if (crashRead) return;
    crashRead = true;
    Sentry.crashedLastRun()
      .then((crashed) => (crashed ? noteCrash() : undefined))
      .catch(() => undefined);
  }, []);

  const ask = useEffectEvent(async (stillQuiet: () => boolean) => {
    if (!userId) return;
    const record = await readRatingRecord(userId);
    const tell = (
      result:
        RatingHold | "asked" | "failed" | "no-prompt" | "test-build" | "unread",
    ) =>
      captureUiEvent("rating-moment", {
        result,
        days: record?.days.length,
        messages: record?.messages,
      });
    if (!record) return tell("unread");
    const hold = ratingHold({
      ...accountOf(data),
      now: Date.now(),
      record,
      listed: Platform.OS in STORE_REVIEW_URLS,
      fromNotification: openedByNotification(),
    });
    if (hold) return tell(hold);
    const store = storeRating();
    if (!store) return tell("no-prompt");
    try {
      if (!(await store.isAvailableAsync())) return tell("test-build");
      if (!stillQuiet()) return;
      await store.requestReview();
      void noteAsked();
      tell("asked");
    } catch (error) {
      Sentry.captureException(error, { tags: { feature: "rating-prompt" } });
      tell("failed");
    }
  });

  // Whether they have been off the list since the app came to the front, and
  // whether a message has gone out since they last left it.
  const moment = useRef({ wentOff: false, sent: false });
  useEffect(() => {
    if (!active) {
      moment.current = { wentOff: false, sent: false };
      return;
    }
    if (!onList) {
      moment.current = { wentOff: true, sent: false };
      return onMessageSent(() => {
        moment.current.sent = true;
      });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quiet = true;
    const wait = () => {
      clearTimeout(timer);
      if (!moment.current.sent) return;
      timer = setTimeout(() => {
        // Closing what is over the list is a touch, which waits again.
        if (isTaken()) return;
        moment.current.sent = false;
        quiet = true;
        void ask(() => quiet);
      }, RATING_RULE.quietMs);
    };
    wait();
    const stops = [
      onTouch(() => {
        quiet = false;
        wait();
      }),
      // A slow send is answered after they are back. One the phone had kept
      // from before, sent as the app opens on the list, is no such moment.
      onMessageSent(() => {
        if (!moment.current.wentOff) return;
        moment.current.sent = true;
        wait();
      }),
    ];
    return () => {
      quiet = false;
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [active, onList, isTaken]);

  return null;
}
