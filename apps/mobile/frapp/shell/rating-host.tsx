import { useEffect, useEffectEvent, useRef } from "react";
import { Platform } from "react-native";
import * as Sentry from "@sentry/react-native";
import { usePathname } from "expo-router";
import { currentUserIdOf, useCurrentUser } from "@repo/hooks";
import { onErrorCard } from "@repo/hooks/error-card-record";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { useScreenTaken } from "@repo/ui/phone/layer";
import { useShownToast } from "@repo/ui/phone/toast";
import { STORE_REVIEW_URLS } from "@repo/validation";
import { mobilePostHogEnvironment } from "@/lib/posthog/config";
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
import { isHeld, onStir } from "../ui/touch-timing";
import { HOME_PATH, PLACE_PATHS, SHELL_PATHS } from "./places";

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

/** Where messages are sent, and the list of direct ones on the way back. */
const CONVERSATIONS: ReadonlySet<string> = new Set([
  SHELL_PATHS.channel,
  SHELL_PATHS.thread,
  PLACE_PATHS.messages,
]);

const placeOf = (path: string) =>
  path === HOME_PATH
    ? "list"
    : CONVERSATIONS.has(path)
      ? "conversation"
      : "elsewhere";

/** What the wait on the list goes by, kept from the conversation before it. */
const NO_MOMENT = {
  /** They came to the list straight from a conversation. */
  fromConversation: false,
  /** A message of theirs went out since they opened that conversation. */
  sent: false,
  /** Something was over the list when it would have asked, and that is told. */
  covered: false,
};

const isStoreBuild = () => mobilePostHogEnvironment() === "production";

function RatingMoments() {
  const active = useAppActive();
  const place = placeOf(usePathname());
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

  useEffect(() => onErrorCard(() => void noteFailure()), []);

  useEffect(() => {
    if (crashRead) return;
    crashRead = true;
    Sentry.crashedLastRun()
      .then((crashed) => (crashed ? noteCrash() : undefined))
      .catch(() => undefined);
  }, []);

  const ask = useEffectEvent(
    async (covered: boolean, stillQuiet: () => boolean) => {
      if (!userId) return;
      const record = await readRatingRecord(userId);
      const tell = (
        result:
          | RatingHold
          | "asked"
          | "covered"
          | "failed"
          | "no-prompt"
          | "test-build"
          | "touched"
          | "unread",
      ) =>
        captureUiEvent("rating-moment", {
          result,
          days: record?.days.length,
          messages: record?.messages,
        });
      if (covered) return tell("covered");
      if (!record) return tell("unread");
      const hold = ratingHold({
        ...accountOf(data),
        now: Date.now(),
        record,
        listed: Platform.OS in STORE_REVIEW_URLS,
        fromNotification: openedByNotification(),
      });
      if (hold) return tell(hold);
      try {
        const store = storeRating();
        if (!store) return tell("no-prompt");
        // Apple's module knows TestFlight, and not a build of our own.
        if (!isStoreBuild() || !(await store.isAvailableAsync())) {
          return tell("test-build");
        }
        if (!stillQuiet()) return tell("touched");
        await store.requestReview();
        void noteAsked();
        tell("asked");
      } catch (error) {
        Sentry.captureException(error, { tags: { feature: "rating-prompt" } });
        tell("failed");
      }
    },
  );

  const moment = useRef(NO_MOMENT);
  useEffect(() => {
    if (!active || place === "elsewhere") {
      moment.current = NO_MOMENT;
      return;
    }
    if (place === "conversation") {
      moment.current = { ...NO_MOMENT, fromConversation: true };
      return onMessageSent(() => {
        moment.current = { ...moment.current, sent: true };
      });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quiet = true;
    const wait = () => {
      clearTimeout(timer);
      if (!moment.current.sent || isHeld()) return;
      timer = setTimeout(() => {
        const covered = isTaken();
        // Closing what is over the list is a touch, which waits again.
        if (covered && moment.current.covered) return;
        moment.current = { ...moment.current, sent: covered, covered };
        quiet = true;
        void ask(covered, () => quiet);
      }, RATING_RULE.quietMs);
    };
    wait();
    const stops = [
      onStir(() => {
        quiet = false;
        wait();
      }),
      // A slow send is answered after they are back. One the phone had kept
      // from before, sent as the app opens on the list, is no such moment.
      onMessageSent(() => {
        if (!moment.current.fromConversation) return;
        moment.current = { ...moment.current, sent: true };
        wait();
      }),
    ];
    return () => {
      quiet = false;
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [active, place, isTaken]);

  return null;
}
