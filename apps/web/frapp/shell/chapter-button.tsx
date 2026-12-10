"use client";

import { ArrowLeftRight, ChevronDown, Settings2 } from "lucide-react";
import { useMemo } from "react";
import {
  chapterSettingsPages,
  useAccessibleChapters,
  useCurrentChapter,
  useSettingsPages,
} from "@repo/hooks";
import {
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  SWITCH_CHAPTER_FAILED,
} from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { Menu, type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { ChapterMark } from "./chapter-mark";
import { useConfirmDropUploads } from "./confirm-drop-uploads";
import { CHAT_PATH, PLACE_PATHS } from "./pages";
import { usePrefetchPages } from "./use-prefetch-pages";

const CHAPTER_NAME_CLASS = "fr:truncate fr:text-body-large fr:font-semibold";

const CHAPTER_BUTTON_CLASS =
  "fr:-ml-1 fr:flex fr:h-control fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:py-0 fr:pr-2.5 fr:pl-1 fr:text-text fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active";

/** A chapter the member is in, as the menu lists it. */
type OtherChapter = { id: string; name: string; university: string | null };

/**
 * What is behind the chapter's name for this member (R15Shell, "the
 * chapter's name by who you are"): Chapter settings for someone who may
 * open them, Switch chapter for someone in more than one.
 */
export function chapterMenuEntries({
  mayOpenSettings,
  others,
  onOpenSettings,
  onSwitch,
}: {
  mayOpenSettings: boolean;
  others: readonly OtherChapter[];
  onOpenSettings: () => void;
  onSwitch: (chapterId: string) => void;
}): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (mayOpenSettings) {
    entries.push({
      label: SHELL_PLACE_NAMES.chapterSettings,
      icon: <Settings2 aria-hidden="true" />,
      onSelect: onOpenSettings,
    });
  }
  if (others.length > 0) {
    entries.push({
      label: SHELL_WORDS.switchChapter,
      icon: <ArrowLeftRight aria-hidden="true" />,
      onSelect: () => undefined,
      submenu: others.map((chapter) => ({
        label: chapter.name,
        detail: chapter.university ?? undefined,
        icon: <ChapterMark name={chapter.name} className="fr:size-icon" />,
        onSelect: () => onSwitch(chapter.id),
      })),
    });
  }
  return entries;
}

/**
 * The chapter's name atop the sidebar: its mark, its name, and the
 * chapter's own menu behind it (Paul, 2026-11-30, 11:36 AM: the chapter's
 * things open from the chapter's name, yours from you).
 *
 * A member of one chapter who may not open its settings has nothing behind
 * the name, so for them it is a plain label with no arrow: a button that
 * opened an empty menu would be a control whose result is a guess
 * (principle 17). In the folded sidebar only the mark shows, and the name
 * is its hover word.
 */
export function ChapterButton({
  form,
  onOpenSettings,
}: {
  form: "full" | "rail";
  onOpenSettings: () => void;
}) {
  const { confirmDrop, dialog: dropDialog } = useConfirmDropUploads();
  const chapter = useCurrentChapter().data as
    | {
        id?: string;
        name?: string;
        logo_url?: string | null;
        branding?: Record<string, unknown>;
      }
    | undefined;
  // Chapter settings for someone who can change something there: the
  // window's own rule (3F, #6456), so the door never opens on an empty group.
  const { pages } = useSettingsPages("web");
  const memberships = useAccessibleChapters().data;
  const selectChapter = useSelectChapter();
  const prefetch = usePrefetchPages();

  const others = useMemo<OtherChapter[]>(
    () =>
      (Array.isArray(memberships) ? memberships : [])
        .filter((membership) => membership.chapter_id !== chapter?.id)
        .map((membership) => ({
          id: membership.chapter_id,
          name: membership.chapter.name,
          university: membership.chapter.university || null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [memberships, chapter?.id],
  );

  const mayOpenSettings = chapterSettingsPages(pages).length > 0;
  const entries = chapterMenuEntries({
    mayOpenSettings,
    others,
    onOpenSettings,
    onSwitch: (chapterId) => {
      // Bulk upload's batch ends with the chapter: ask first (#3499).
      void confirmDrop("switch").then((agreed) => {
        if (!agreed) return;
        void selectChapter(chapterId).then((opened) => {
          // A full load: every read on screen belongs to the chapter left.
          if (opened) window.location.assign(CHAT_PATH);
          else toast({ line: SWITCH_CHAPTER_FAILED });
        });
      });
    },
  });

  const name = chapter?.name ?? "";
  const mark = (
    <ChapterMark
      name={name}
      branding={chapter?.branding}
      logoUrl={chapter?.logo_url}
    />
  );
  const rail = form === "rail";

  if (entries.length === 0) {
    return rail ? (
      <HoverWord word={name || null} side="right">
        <span tabIndex={0} className={cn("fr:rounded-tile", FOCUS_CLASS)}>
          {mark}
        </span>
      </HoverWord>
    ) : (
      <div className="fr:flex fr:h-control fr:min-w-0 fr:items-center fr:gap-2.5">
        {mark}
        <span className={CHAPTER_NAME_CLASS}>{name}</span>
      </div>
    );
  }

  const label = name ? `${name}, chapter menu` : "Chapter menu";
  return (
    <>
      {dropDialog}
      <Menu
        label={label}
        align="start"
        entries={entries}
        // Chapter settings is fetched as the menu opens, so its row opens it
        // without waiting on the web server (#7605).
        onOpenChange={(opened) => {
          if (opened && mayOpenSettings) prefetch([PLACE_PATHS.chapterSettings]);
        }}
        trigger={
          rail ? (
            <button
              type="button"
              aria-label={label}
              className={cn(
                "fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0",
                FOCUS_CLASS,
              )}
            >
              {mark}
            </button>
          ) : (
            <button
              type="button"
              aria-label={label}
              className={cn(CHAPTER_BUTTON_CLASS, FOCUS_CLASS)}
            >
              {mark}
              <span className={CHAPTER_NAME_CLASS}>{name}</span>
              <ChevronDown
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0 fr:text-text-faint"
              />
            </button>
          )
        }
      />
    </>
  );
}
