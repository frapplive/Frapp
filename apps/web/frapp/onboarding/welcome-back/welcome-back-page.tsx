"use client";

import { useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useChapterAccent, useWelcomeBackData } from "@repo/hooks";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { HOME_PATH } from "../../routes";
import { CHAT_PATH } from "../../shell/pages";
import { Window } from "../../ui/window";
import { owesSignedInCard, rememberHeldAccount } from "./welcome-back-memory";
import { WelcomeBackScreen } from "./welcome-back-screen";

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

  function leave(to: string) {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    if (data.userId) {
      owesSignedInCard(data.userId);
      rememberHeldAccount(data.userId);
    }
    router.replace(to);
  }

  if (!data.ready) return <Window accent={style}>{null}</Window>;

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
      onContinue={() => leave(CHAT_PATH)}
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
