import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  chapterSettingsPages,
  useListChapters,
  useSettingsPages,
} from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import {
  COUNCIL_CHAPTERS_COPY,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  SWITCH_CHAPTER_FAILED,
  hasCouncilCalendar,
  hasCouncilChapters,
  hasCouncilRecruitment,
  type ShellPlace,
} from "@repo/validation";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { tenantRowBody } from "@/lib/tenant-kind";
import { color, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ChapterMark } from "./chapter-mark";
import { HOME_PATH, PLACE_PATHS, PLACE_SYMBOLS, SHELL_PATHS } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * The places the chapter's page lists, in the boards' order (R10Phones,
 * "The chapter's page"). Messages and Calendar are tabs, so they are not
 * rows here.
 */
const PAGE_PLACES: readonly ShellPlace[] = [
  "directory",
  "resources",
  "recruitment",
  // The chapter's albums (Paul, 2026-12-11, the 3H sheet: P3HPhoneChapter).
  "photos",
];

/**
 * Whether the chapter's page would hold a row for this member: a place of
 * the chapter's, its settings, a council's Chapters, or another chapter to
 * switch to. With none,
 * the chapter's name atop Chat is a plain title, not a door to an empty page.
 */
export function chapterPageHasRows(
  places: readonly ShellPlace[],
  chapterCount: number,
  /** Whether they have a Chapter settings page (`useHasChapterSettings`). */
  chapterSettings: boolean,
  /** Whether it is a council's, read by them (`hasCouncilChapters`). */
  councilChapters = false,
): boolean {
  return (
    chapterCount > 1 ||
    chapterSettings ||
    councilChapters ||
    PAGE_PLACES.some((place) => places.includes(place))
  );
}

/**
 * Whether this member has Chapter settings: a Chapter page holding a
 * setting they can change, by the Settings lists' own rule (3F, #6456), as
 * web's chapter button reads it. The chapter's name and the page's row both
 * read this, so the name never opens a page without the row it promised.
 */
export function useHasChapterSettings(): boolean {
  return chapterSettingsPages(useSettingsPages("phone").pages).length > 0;
}

/**
 * The chapter's page (R10Phones; Paul, 2026-11-30, 11:50 AM): everything
 * that is the chapter's, in one place. Its mark and name, then the
 * Directory, Resources, Recruitment and Photos, then Chapter settings and Switch
 * chapter, each drawn only for someone who has it (`shellPlaces`). A
 * council's page leads with its Recruitment (#8788) and Chapters (#8307), as
 * web's council sidebar draws them after Messages.
 *
 * Switch chapter opens a sheet of the member's chapters: one short pick
 * over the page, with a check on the one that is open. The board draws the
 * row and not what it opens.
 *
 * Not drawn: the board's line of member counts under the name ("47 actives ·
 * 212 alumni") and Recruitment's "14 prospects". Neither number is in
 * anything the shell already reads, and a made-up one is never shown; the
 * Directory's and Recruitment's stages bring theirs.
 */
export function ChapterPage() {
  const open = useShellNav();
  const warmPlace = useWarmPlace();
  const { chapter, places, access } = useShellAccess();
  const { chapterId } = useAuthSession();
  const chapters = useListChapters();
  const selectChapter = useSelectChapter();
  const [switching, setSwitching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const pagePlaces = PAGE_PLACES.filter((place) => places.includes(place));
  const settings = useHasChapterSettings();
  const several = memberships.length > 1;
  const councilCalendar = hasCouncilCalendar(access);
  const councilChapters = hasCouncilChapters(access);
  const councilRecruitment = hasCouncilRecruitment(access);

  const pick = (id: string) => {
    if (id === chapterId) {
      setSwitching(false);
      return;
    }
    if (opening) return;
    setOpening(id);
    void selectChapter(id).then((opened) => {
      setOpening(null);
      setSwitching(false);
      if (opened) open(HOME_PATH);
      else errorToast({ line: SWITCH_CHAPTER_FAILED });
    });
  };

  const placeRow = (place: ShellPlace) => (
    <Row
      key={place}
      size="base"
      lead={<Symbol name={PLACE_SYMBOLS[place]} tint={color.textMuted} />}
      title={SHELL_PLACE_NAMES[place]}
      trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
      onOpen={() => open(PLACE_PATHS[place])}
      // The place starts loading as the finger lands (#7607).
      onPressIn={() => warmPlace(place)}
    />
  );

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={SHELL_WORDS.chat}
          thing={chapter?.name ?? undefined}
        />
      }
    >
      <View style={styles.head}>
        <ChapterMark
          size="large"
          name={chapter?.name}
          logoUrl={chapter?.logo_url}
          branding={chapter?.branding}
        />
        {chapter?.name ? (
          <Text accessibilityRole="header" style={styles.name}>
            {chapter.name}
          </Text>
        ) : null}
      </View>
      <View style={styles.groups}>
        {pagePlaces.length > 0 ||
        councilCalendar ||
        councilChapters ||
        councilRecruitment ? (
          <Group>
            {councilCalendar ? (
              <Row
                key="council-calendar"
                size="base"
                lead={<Symbol name="calendar" tint={color.textMuted} />}
                title={SHELL_PLACE_NAMES.calendar}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => open(SHELL_PATHS.councilCalendar)}
              />
            ) : null}
            {councilRecruitment ? (
              <Row
                key="council-recruitment"
                size="base"
                lead={
                  <Symbol
                    name={PLACE_SYMBOLS.recruitment}
                    tint={color.textMuted}
                  />
                }
                title={COUNCIL_RECRUITMENT_WORDS.title}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => open(SHELL_PATHS.councilRecruitment)}
              />
            ) : null}
            {councilChapters ? (
              <Row
                key="council-chapters"
                size="base"
                lead={<Symbol name="council" tint={color.textMuted} />}
                title={COUNCIL_CHAPTERS_COPY.title}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => open(SHELL_PATHS.councilChapters)}
              />
            ) : null}
            {pagePlaces.map(placeRow)}
          </Group>
        ) : null}
        {settings || several ? (
          <Group>
            {settings ? placeRow("chapterSettings") : null}
            {several ? (
              <Row
                key="switch"
                size="base"
                lead={<Symbol name="switchChapter" tint={color.textMuted} />}
                title={SHELL_WORDS.switchChapter}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => setSwitching(true)}
              />
            ) : null}
          </Group>
        ) : null}
      </View>
      <Sheet
        open={switching}
        onClose={() => setSwitching(false)}
        title={SHELL_WORDS.switchChapter}
      >
        <Group>
          {memberships.map((membership) => {
            const current = membership.chapter_id === chapterId;
            return (
              <Row
                key={membership.chapter_id}
                lead={
                  <ChapterMark
                    name={membership.chapter.name}
                    branding={membership.chapter.branding}
                  />
                }
                title={membership.chapter.name}
                meta={tenantRowBody(membership) || undefined}
                current={current}
                trailing={
                  current ? (
                    <Symbol name="check" tint={color.text} />
                  ) : undefined
                }
                onOpen={() => pick(membership.chapter_id)}
              />
            );
          })}
        </Group>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
    paddingBottom: space[6],
  },
  name: { ...text("display"), color: color.text, textAlign: "center" },
  groups: { gap: space[4] },
});
