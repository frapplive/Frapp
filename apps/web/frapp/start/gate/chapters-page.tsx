"use client";

import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import {
  type ChapterOpened,
  useYourChapters,
  type YourChapter,
} from "@repo/hooks/use-your-chapters";
import { START_WORDS } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { JOIN_PATH } from "../../routes";
import { ChapterMark } from "../../shell/chapter-mark";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { useFailureToast } from "../../ui/failure-toast";
import { AwayProvider } from "../away";
import { Card, CardRow, Opens, RowWords } from "../find/cards";
import { useLeaving } from "../leaving";
import { Stage } from "../stage";
import { Later, Says } from "../words";
import { useSeen } from "../use-seen";
import { useOwnEmail } from "./own-email";

/**
 * Which chapter to open, for an account in several with none chosen
 * (`useYourChapters`), the web's twin of the phone's
 * `frapp/start/gate/chapters-step.tsx`: a press puts that chapter's house on
 * the street while it opens, then its door opens for as long as the app takes
 * to be let in (`AppGate`).
 */
export function ChaptersPage() {
  const yours = useYourChapters({ open: useOpenChapter() });
  const leaving = useLeaving(useOwnEmail());
  useFailureToast(yours.failure, {
    track: "your-chapters: open failed",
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
              variant="main"
              className="fr:w-full"
              pending={unread.retrying}
              onClick={unread.retry}
            >
              {START_WORDS.tryAgain}
            </Button>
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
      <CardRow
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
        <RowWords title={name} detail={school} />
        <Opens />
      </CardRow>
    </div>
  );
}

/** This browser's chapter switch, and whether the server refused it. */
function useOpenChapter(): (chapterId: string) => Promise<ChapterOpened> {
  const select = useSelectChapter();
  return async (chapterId) => {
    let refused = false;
    const opened = await select(chapterId, {
      onRefused: () => {
        refused = true;
      },
    });
    return opened ? "opened" : refused ? "refused" : "failed";
  };
}
