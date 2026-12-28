"use client";

import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import {
  useYourChapters,
  type YourChapter,
} from "@repo/hooks/use-your-chapters";
import { START_WORDS } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { JOIN_PATH } from "../../routes";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { Button } from "@repo/ui/web/button";
import { cn } from "../../ui/cn";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { errorToast } from "@repo/ui/web/toast";
import { AwayProvider } from "../away";
import { FindRow, FindWords, Opens } from "@repo/ui/web/find-card";
import { Card } from "../find/cards";
import { useLeaving } from "../leaving";
import { Stage } from "../stage";
import { Later, Says } from "../words";
import { useSeen } from "../use-seen";
import { useOwnEmail } from "./own-email";

const OPEN_FAILED = "your-chapters: open failed";

/**
 * Which chapter to open, for an account in several with none chosen
 * (`useYourChapters`), the web's twin of the phone's
 * `frapp/start/gate/chapters-step.tsx`: a press puts that chapter's house on
 * the street while it opens, then its door opens for as long as the app takes
 * to be let in (`AppGate`).
 */
export function ChaptersPage() {
  const yours = useYourChapters({
    select: useSelectChapter(),
    say: (line) => errorToast({ line, track: OPEN_FAILED }),
  });
  const leaving = useLeaving(useOwnEmail());
  useFailureToast(yours.failure, {
    track: OPEN_FAILED,
    retry: yours.tryAgain,
  });
  const { chapters, unread, picked } = yours;

  return (
    <AwayProvider value={yours.opened ? "through" : "no"}>
      <Stage
        step="chapters"
        label={START_WORDS.chaptersTitle}
        view={yours.house}
        menu={leaving.menu}
        layers={leaving.dialog}
      >
        {unread ? (
          <>
            <Says title={unread.title} line={unread.line} />
            <Button
              label={START_WORDS.tryAgain}
              variant="main"
              wide
              pending={unread.retrying}
              onClick={unread.retry}
            />
          </>
        ) : (
          <>
            <Says title={START_WORDS.chaptersTitle} />
            <Fitted rows={chapters?.length ?? 0}>
              <Card>
                {chapters?.map((chapter, index) => (
                  <ChapterRow
                    key={chapter.id}
                    chapter={chapter}
                    ruled={index > 0}
                    behind={picked !== null && picked !== chapter.id}
                    onClick={() => yours.pick(chapter.id)}
                  />
                ))}
              </Card>
            </Fitted>
            <Later
              label={START_WORDS.joinAnother}
              held={picked !== null}
              // Joining is outside the app, whose pages have a root of their own.
              onClick={() => window.location.assign(JOIN_PATH)}
            />
          </>
        )}
      </Stage>
    </AwayProvider>
  );
}

/**
 * More chapters than there is room for: what doesn't fit comes off the list,
 * which scrolls, so its title and the way on under it stay where they are.
 */
function Fitted({ rows, children }: { rows: number; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const { height, beside, narrow } = useSeen();
  useLayoutEffect(() => {
    const own = list.current;
    const page = own?.closest("main")?.firstElementChild;
    if (!own || !page) return;
    own.style.maxHeight = "";
    const over = page.scrollHeight - page.clientHeight;
    if (over > 0) own.style.maxHeight = `${own.offsetHeight - over}px`;
    // Not on every draw: measuring takes a scrolled list back to its top.
  }, [rows, height, beside, narrow]);
  return (
    <div ref={list} className="fr:flex fr:flex-col">
      {children}
    </div>
  );
}

/** One chapter: its letters on its own colour, its name and its school. */
function ChapterRow({
  chapter: { name, school, letters, accent },
  ruled,
  behind,
  onClick,
}: {
  chapter: YourChapter;
  ruled: boolean;
  /** Another was pressed, which stays as it was: it is what opens. */
  behind: boolean;
  onClick: () => void;
}) {
  return (
    <div className={cn(behind && "fr:opacity-in-flight")}>
      <FindRow
        track="your-chapters: open"
        label={`${name}, ${school}`}
        ruled={ruled}
        onClick={onClick}
      >
        <span
          className="fr:flex"
          style={
            accent ? (chapterAccentVars(accent) as CSSProperties) : undefined
          }
        >
          <ChapterMark name={name} text={letters} size="large" />
        </span>
        <FindWords title={name} detail={school} />
        <Opens />
      </FindRow>
    </div>
  );
}
