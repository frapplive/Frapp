import { useRef, useState } from "react";
import { FRAPP_HOUSE, type HouseView } from "@repo/house-scene/view";
import { ERROR_CARD_WORDS, START_WORDS } from "@repo/validation";
import { chapterMarkFor } from "./chapter-identity";
import { errorCopy } from "./error-copy";
import { chapterOnTheStreet } from "./start-house";
import { readChapterAccent } from "./use-chapter-accent";
import { useListChapters, type ChapterMembershipSummary } from "./use-chapters";
import type { ActionFailure } from "./use-failure-line";

/**
 * An account in several chapters with none chosen, on web and the phone alike:
 * its chapters, and opening one through the app's own chapter switch (`select`).
 * The street shows Frapp's house until one is pressed, then that chapter's.
 *
 * A chapter the server refuses is one they were removed from: it goes from the
 * list, which is read again, and there is nothing to retry. With one left the
 * app may open that one, so it is said (`say`) and not kept in this screen's
 * state, which would take the line away with the screen.
 *
 * A subpath export (`@repo/hooks/use-your-chapters`), like `./founding`.
 */
export type YourChapter = {
  id: string;
  name: string;
  school: string;
  /** Its short name, its letters or its initials, as its mark says them. */
  letters: string;
  /** Its own colours, where it has a palette. */
  accent: ReturnType<typeof readChapterAccent>;
};

export function useYourChapters({
  select,
  say,
  enabled = true,
}: {
  /** False: it isn't open. `onRefused` first, where the server said no. */
  select: (
    chapterId: string,
    options: { onRefused: () => void },
  ) => Promise<boolean>;
  /** An error line that outlives this screen. */
  say: (line: string) => void;
  enabled?: boolean;
}) {
  const list = useListChapters({ enabled });
  const rows = Array.isArray(list.data) ? list.data : null;
  const [picked, setPicked] = useState<{ id: string; open: boolean } | null>(
    null,
  );
  const [failure, setFailure] = useState<
    (ActionFailure & { id: string }) | null
  >(null);
  // Two presses in one frame are one press.
  const opening = useRef(false);

  async function pick(id: string) {
    if (opening.current) return;
    opening.current = true;
    setFailure(null);
    setPicked({ id, open: false });
    let refused = false;
    const opened = await select(id, {
      onRefused: () => {
        refused = true;
      },
    });
    if (opened) {
      setPicked({ id, open: true });
      return;
    }
    opening.current = false;
    setPicked(null);
    if (refused) {
      say(START_WORDS.chapterRefused);
      void list.refetch();
    } else setFailure({ line: START_WORDS.chapterFailed, retry: true, id });
  }

  const row = rows?.find(({ chapter_id }) => chapter_id === picked?.id);
  return {
    /** Null until they have been read. */
    chapters: rows?.map(yourChapter) ?? null,
    /** They couldn't be read. */
    unread:
      list.isError && !rows
        ? {
            title: ERROR_CARD_WORDS.title,
            line: errorCopy(list.error),
            retrying: list.isFetching,
            retry: () => void list.refetch(),
          }
        : null,
    house: row ? yourHouse(row) : FRAPP_HOUSE,
    /** The one being opened, until it is open or wouldn't. */
    picked: picked?.id ?? null,
    /** It is this account's chapter now: go in. */
    opened: picked?.open === true,
    pick: (id: string) => void pick(id),
    failure,
    tryAgain: () => {
      if (failure) void pick(failure.id);
    },
  };
}

/** One of them, as its row and its mark say it. */
export function yourChapter({
  chapter_id: id,
  chapter,
}: ChapterMembershipSummary): YourChapter {
  return {
    id,
    name: chapter.name,
    school: chapter.university,
    letters: chapterMarkFor(chapter).text,
    accent: readChapterAccent(chapter.theme_palette),
  };
}

/** Its own house, across the street. */
export function yourHouse({ chapter }: ChapterMembershipSummary): HouseView {
  return chapterOnTheStreet(
    { name: chapter.name, accent: chapter.accent_color },
    chapterMarkFor(chapter).text,
  );
}
