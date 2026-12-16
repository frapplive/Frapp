"use client";

import { useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useChapterAccent, useWelcomeBackData } from "@repo/hooks";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { WELCOME_BACK_WORDS } from "@repo/validation";
import { realPathFor } from "../../preview.js";
import { HOME_PATH } from "../../routes";
import { CHAT_PATH } from "../../shell/pages";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { House } from "../house";
import { JoinFrame } from "../join/join-frame";
import { owesSignedInCard, rememberHeldAccount } from "./welcome-back-memory";
import { WelcomeBackScreen } from "./welcome-back-screen";

/**
 * Whether the address the member came to names somewhere of its own (an
 * emailed event, a message's link), rather than the app's own landing
 * (`/`, Messages, or Chat with nothing named). The gate draws Welcome back
 * in place of that page, so Continue then stays on it instead of opening
 * the chapter's channel, and the link carried through sign-in is kept.
 */
export function asksForSomewhere(pathname: string, search: string): boolean {
  const real = realPathFor(pathname);
  if (real === "/") return false;
  if (real === HOME_PATH || real === CHAT_PATH) return search.length > 1;
  return true;
}

/**
 * Back in a new browser (Cutover 4.6, #6564): the gate draws this in place
 * of the app for a member whose account this browser has never held
 * (`welcome-back`), once the chapter is chosen. Welcome back, then the
 * chapter's channel, where the "Signed in on this browser" card waits once
 * (`signed-in-card.tsx`); back after a long time, Catch me up opens
 * Announcements and Go to Messages skips. The web has no Notifications step.
 *
 * Leaving marks the account held in this browser, so the gate opens and
 * Welcome back never shows here again.
 */
export function WelcomeBackPage() {
  const router = useRouter();
  const data = useWelcomeBackData();
  const accent = useChapterAccent();
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false);

  const style = accent
    ? (chapterAccentVars(accent) as CSSProperties)
    : undefined;

  /** `to` null: stay on the page asked for, which the gate now opens. */
  function leave(to: string | null) {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    if (data.userId) {
      owesSignedInCard(data.userId);
      rememberHeldAccount(data.userId);
    }
    if (to !== null) router.replace(to);
  }

  if (!data.ready) {
    // The phone's still shape (`welcome-back-flow.tsx`): the heading's
    // lines and the house's blueprint, until the account and chapter read.
    const title = WELCOME_BACK_WORDS.title(null);
    return (
      <JoinFrame
        label={title}
        accent={style}
        heading={
          <Skeleton label={title}>
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" className="fr:mt-3" />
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
      accent={style}
      pending={leaving}
      onContinue={() =>
        leave(
          asksForSomewhere(window.location.pathname, window.location.search)
            ? null
            : CHAT_PATH,
        )
      }
      onCatchUp={() =>
        leave(
          data.announcementsId
            ? `${CHAT_PATH}?channel=${encodeURIComponent(data.announcementsId)}`
            : CHAT_PATH,
        )
      }
      onSkip={() => leave(HOME_PATH)}
    />
  );
}
