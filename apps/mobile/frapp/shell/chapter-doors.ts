import { chapterSettingsPages, useSettingsPages } from "@repo/hooks";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  COUNCIL_CHAPTERS_COPY,
  SHELL_PLACE_NAMES,
  hasCouncilCalendar,
  hasCouncilChapters,
  hasCouncilRecruitment,
  type ShellPlace,
} from "@repo/validation";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { PLACE_PATHS, PLACE_SYMBOLS, SHELL_PATHS } from "./places";

/** One of the chapter's places that has no tab of its own. */
export type ChapterDoor = {
  key: string;
  label: string;
  symbol: SymbolName;
  path: string;
  /** What starts loading as the finger lands (`useWarmPlace`, #7607). */
  place?: ShellPlace;
};

/** In the Chapter tab's order (#9142). Calendar is a tab, so it isn't listed. */
const PLACES: readonly ShellPlace[] = [
  "directory",
  "resources",
  // The chapter's albums (Paul, 2026-12-11), beside Resources on the tab.
  "photos",
  "recruitment",
];

const door = (place: ShellPlace): ChapterDoor => ({
  key: place,
  label: SHELL_PLACE_NAMES[place],
  symbol: PLACE_SYMBOLS[place],
  path: PLACE_PATHS[place],
  place,
});

/**
 * The chapter's places this member has, for the Chapter tab's tiles and the
 * bar's Go to: one list, so a place is never in one and missing from the other. A
 * council leads with its own Calendar, its Recruitment (#8788) and its
 * Chapters (#8307), as web's council sidebar draws them.
 *
 * `settings` is Chapter settings, for a member with a Chapter page holding a
 * setting they can change, by the Settings lists' own rule (3F, #6456).
 */
export function useChapterDoors(): {
  places: ChapterDoor[];
  settings: ChapterDoor | null;
} {
  // As this phone last saw them until the live answers land (#8691): the bar
  // opens over the shell before the gate has them.
  const { places, access } = useShellLook();
  const settings = chapterSettingsPages(useSettingsPages("phone").pages);
  return {
    places: [
      ...(hasCouncilCalendar(access)
        ? [
            {
              key: "council-calendar",
              label: SHELL_PLACE_NAMES.calendar,
              symbol: "calendar" as const,
              path: SHELL_PATHS.councilCalendar,
            },
          ]
        : []),
      ...(hasCouncilRecruitment(access)
        ? [
            {
              key: "council-recruitment",
              label: COUNCIL_RECRUITMENT_WORDS.title,
              symbol: PLACE_SYMBOLS.recruitment,
              path: SHELL_PATHS.councilRecruitment,
            },
          ]
        : []),
      ...(hasCouncilChapters(access)
        ? [
            {
              key: "council-chapters",
              label: COUNCIL_CHAPTERS_COPY.title,
              symbol: "council" as const,
              path: SHELL_PATHS.councilChapters,
            },
          ]
        : []),
      ...PLACES.filter((place) => places.includes(place)).map(door),
    ],
    settings: settings.length > 0 ? door("chapterSettings") : null,
  };
}
