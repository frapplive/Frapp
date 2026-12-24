"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import {
  chapterSettingsPages,
  settingsPagesFor,
  useAccessibleChapters,
  useCurrentChapter,
  useSettingsPages,
} from "@repo/hooks";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  COUNCIL_HOME_COPY,
  isModuleEnabled,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  SWITCH_CHAPTER_FAILED,
} from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ChapterMark } from "./chapter-mark";
import { useConfirmDropUploads } from "./confirm-drop-uploads";
import { START_COUNCIL_PATH } from "../routes";
import { CHAT_PATH, PLACE_PATHS } from "./pages";
import { usePrefetchPages } from "./use-prefetch-pages";

/** On a second line when it doesn't fit on one: most organizations' names don't. */
const CHAPTER_NAME_CLASS =
  "fr:line-clamp-2 fr:text-left fr:text-body-large fr:font-semibold fr:wrap-anywhere";

const CHAPTER_BUTTON_CLASS =
  "fr:-ml-1 fr:flex fr:min-h-control fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:py-0 fr:pr-2.5 fr:pl-1 fr:text-text fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active";

/** A chapter the member is in, as the menu lists it. */
type OtherChapter = { id: string; name: string; university: string | null };

/**
 * What is behind the chapter's name for this member (R15Shell, "the
 * chapter's name by who you are"): Chapter settings (a council's are
 * Council settings) for someone who may open them, Switch chapter for
 * someone in more than one, and Start a council for everyone, last
 * (#7695), where today's account menu has it beside Join another chapter,
 * as Discord's server list ends in Add a server and Slack's workspace menu
 * in Add a workspace.
 */
export function chapterMenuEntries({
  mayOpenSettings,
  council = false,
  others,
  onOpenSettings,
  onSwitch,
  onStartCouncil,
}: {
  mayOpenSettings: boolean;
  /** The open space is a council's. */
  council?: boolean;
  others: readonly OtherChapter[];
  onOpenSettings: () => void;
  onSwitch: (chapterId: string) => void;
  onStartCouncil?: () => void;
}): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (mayOpenSettings) {
    entries.push({
      label: council
        ? COUNCIL_HOME_COPY.settings
        : SHELL_PLACE_NAMES.chapterSettings,
      icon: <S.settings aria-hidden="true" />,
      onSelect: onOpenSettings,
    });
  }
  if (others.length > 0) {
    entries.push({
      label: SHELL_WORDS.switchChapter,
      icon: <S.switchChapter aria-hidden="true" />,
      onSelect: () => undefined,
      submenu: others.map((chapter) => ({
        label: chapter.name,
        track: "chapter-button: chapter name",
        detail: chapter.university ?? undefined,
        icon: <ChapterMark name={chapter.name} className="fr:size-icon" />,
        onSelect: () => onSwitch(chapter.id),
      })),
    });
  }
  if (onStartCouncil) {
    if (entries.length > 0) entries.push("separator");
    entries.push({
      label: START_COUNCIL_ENTRY.action,
      icon: <S.council aria-hidden="true" />,
      onSelect: onStartCouncil,
    });
  }
  return entries;
}

/**
 * The chapter's name atop the sidebar: its mark, its name, and the
 * chapter's own menu behind it (Paul, 2026-11-30, 11:36 AM: the chapter's
 * things open from the chapter's name, yours from you).
 *
 * Every member has something behind the name since Start a council joined
 * the menu (#7695), so it is always a button with its arrow. In the folded
 * sidebar only the mark shows, and the menu is its press.
 */
export function ChapterButton({
  form,
  onOpenSettings,
}: {
  form: "full" | "rail";
  onOpenSettings: () => void;
}) {
  const { confirmDrop, dialog: dropDialog } = useConfirmDropUploads();
  const chapter = useCurrentChapter().data as { id?: string } | undefined;
  // Its name and mark, as this browser last saw them until the read answers.
  const { chapter: look, access } = useShellLook();
  const router = useRouter();
  // Chapter settings for someone who can change something there: the
  // window's own rule (3F, #6456), so the door never opens on an empty group.
  // By the kept permissions while the live ones are out (#8691), so the menu
  // doesn't gain a row above the pointer; the window waits for the live ones.
  const { context } = useSettingsPages("web");
  const pages = settingsPagesFor({
    ...context,
    permissions: access.permissions ?? undefined,
    council: access.kind === "council",
    isModuleEnabled: access.enabledModules
      ? (key) => isModuleEnabled(access.enabledModules, key)
      : undefined,
  });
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
    council: access.kind === "council",
    others,
    onOpenSettings,
    onStartCouncil: () => router.push(START_COUNCIL_PATH),
    onSwitch: (chapterId) => {
      // Bulk upload's batch ends with the chapter: ask first (#3499).
      void confirmDrop("switch").then((agreed) => {
        if (!agreed) return;
        void selectChapter(chapterId).then((opened) => {
          // A full load: every read on screen belongs to the chapter left.
          if (opened) window.location.assign(CHAT_PATH);
          else errorToast({ line: SWITCH_CHAPTER_FAILED });
        });
      });
    },
  });

  const name = look?.name ?? "";
  const mark = (
    <ChapterMark
      name={name}
      branding={look?.branding}
      logoUrl={look?.logo_url}
    />
  );
  const rail = form === "rail";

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
          if (opened && mayOpenSettings)
            prefetch([PLACE_PATHS.chapterSettings]);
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
              <S.expand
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
