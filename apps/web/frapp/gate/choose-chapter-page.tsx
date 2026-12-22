"use client";

import { useState, type CSSProperties } from "react";
import {
  firstOnStreet,
  houseCountsFrom,
  useChapterStreet,
  useCurrentUser,
  type ChapterMembershipSummary,
  type ChapterOnStreet,
} from "@repo/hooks";
import {
  chapterAccentVars,
  readChapterAccent,
} from "@repo/chapter-theme/accent-vars";
import { space } from "@repo/theme/tokens";
import { CHAPTER_STREET_WORDS, CHOOSE_CHAPTER_WORDS } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { House } from "../onboarding/house";
import { JoinFrame, JoinHeading } from "../onboarding/join/join-frame";
import { JOIN_PATH } from "../routes";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { useFailureToast } from "../ui/failure-toast";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * "Your chapters" (Cutover 4.4, #6562, restyled in 4.6, #6564 after
 * `N-PhoneStates` "Two chapters"), for a member of several with none chosen
 * yet: a new browser whose sign-in named none. "Where to, Jordan?" over the
 * member's chapters as houses on one street, each with its mark, member
 * count and unread count (`useChapterStreet`). The first is outlined; a
 * press outlines another, and Open <chapter> opens it; the gate then carries
 * on with that chapter's own questions (Welcome back among them). Join
 * another chapter opens joining. Inside the app the same list opens from
 * Switch chapter. The phone's `choose-chapter-screen.tsx`.
 */
export function ChooseChapterPage({
  memberships,
}: {
  memberships: readonly ChapterMembershipSummary[];
}) {
  const selectChapter = useSelectChapter();
  const me = useCurrentUser();
  const ids = memberships.map((row) => row.chapter_id);
  const street = useChapterStreet(ids, { enabled: ids.length > 0 });
  const [chosen, setChosen] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  // The chapter that wouldn't open, for Try again.
  const [failed, setFailed] = useState<string | null>(null);

  const selected =
    chosen && ids.includes(chosen) ? chosen : firstOnStreet(ids, null);
  const selectedRow =
    memberships.find((row) => row.chapter_id === selected) ?? null;

  async function open(chapterId: string) {
    if (opening) return;
    setFailed(null);
    setOpening(chapterId);
    const opened = await selectChapter(chapterId);
    if (!opened) {
      setOpening(null);
      setFailed(chapterId);
    }
  }
  useFailureToast(
    failed ? { line: CHOOSE_CHAPTER_WORDS.failed, retry: true } : null,
    {
      track: "choose-chapter-page: open failed",
      retry: () => {
        if (failed) void open(failed);
      },
    },
  );

  const name =
    (me.data as { display_name?: string | null } | undefined)?.display_name ??
    null;

  return (
    <JoinFrame
      label={CHAPTER_STREET_WORDS.eyebrow}
      keepHouse
      heading={
        <JoinHeading
          eyebrow={CHAPTER_STREET_WORDS.eyebrow}
          title={CHAPTER_STREET_WORDS.title(name)}
        />
      }
      house={(width) => (
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:items-stretch fr:gap-3 fr:p-0">
          {memberships.map((membership) => (
            <ChapterHouse
              key={membership.chapter_id}
              membership={membership}
              onStreet={street[membership.chapter_id]}
              width={
                (width - space[3] * (Math.min(memberships.length, 2) - 1)) /
                Math.min(Math.max(memberships.length, 1), 2)
              }
              selected={membership.chapter_id === selected}
              onPress={() => setChosen(membership.chapter_id)}
            />
          ))}
        </ul>
      )}
      panel={
        <>
          {selectedRow ? (
            <Button
              track="choose-chapter-page: open"
              variant="main"
              pending={opening !== null}
              onClick={() => void open(selectedRow.chapter_id)}
            >
              {CHAPTER_STREET_WORDS.open(selectedRow.chapter.name)}
            </Button>
          ) : null}
          <Button onClick={() => window.location.assign(JOIN_PATH)}>
            {CHAPTER_STREET_WORDS.another}
          </Button>
        </>
      }
    />
  );
}

/** One chapter's house on the street, with its name and counts under it. */
function ChapterHouse({
  membership,
  onStreet,
  width,
  selected,
  onPress,
}: {
  membership: ChapterMembershipSummary;
  onStreet: ChapterOnStreet | undefined;
  width: number;
  selected: boolean;
  onPress: () => void;
}) {
  const chapter = membership.chapter;
  // Each house in its own chapter's colour, not the current one's.
  const palette = readChapterAccent(chapter.theme_palette);
  const house = onStreet?.house;
  const members = onStreet?.members ?? null;
  const unread = onStreet?.unread ?? 0;
  return (
    <li style={{ width }}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={[
          chapter.name,
          members !== null ? CHAPTER_STREET_WORDS.members(members) : null,
          unread > 0 ? CHAPTER_STREET_WORDS.unread(unread) : null,
        ]
          .filter(Boolean)
          .join(", ")}
        data-chapter={membership.chapter_id}
        onClick={onPress}
        className={cn(
          "fr:flex fr:h-full fr:w-full fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:bg-raised fr:p-3 fr:text-left",
          selected ? "fr:border-text-muted" : "fr:border-line",
          FOCUS_CLASS,
        )}
      >
        <span
          style={
            palette ? (chapterAccentVars(palette) as CSSProperties) : undefined
          }
        >
          <House
            counts={house ? houseCountsFrom(house) : null}
            state={house ? "lit" : "empty"}
            chapter={{ name: chapter.name, branding: chapter.branding ?? null }}
            width={width - space[3] * 2}
          />
        </span>
        <span className="fr:flex fr:w-full fr:flex-col fr:gap-1">
          <span className="fr:text-label fr:font-semibold fr:text-text">
            {chapter.name}
          </span>
          {members !== null ? (
            <span className="fr:text-meta fr:text-text-muted">
              {CHAPTER_STREET_WORDS.members(members)}
            </span>
          ) : null}
          {unread > 0 ? (
            <span className="fr:mt-1 fr:self-start fr:rounded-chip fr:bg-accent-subtle-bg fr:px-2 fr:py-0.5 fr:text-caption fr:font-semibold fr:text-accent-text">
              {CHAPTER_STREET_WORDS.unread(unread)}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}
