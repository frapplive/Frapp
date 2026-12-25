import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useListChapters } from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import {
  SHELL_WORDS,
  START_WORDS,
  SWITCH_CHAPTER_FAILED,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSelectChapter } from "@/lib/select-chapter";
import { tenantRowBody } from "@/lib/tenant-kind";
import { START_COUNCIL_FLOW_PATH } from "../start/paths";
import { color, size, space, text } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ChapterMark } from "./chapter-mark";
import { type ChapterDoor, useChapterDoors } from "./chapter-doors";
import { HOME_PATH } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * The chapter's page (R10Phones; Paul, 2026-11-30, 11:50 AM): everything
 * that is the chapter's, in one place. Its mark and name, then the
 * Directory, Resources, Recruitment and Photos, then Chapter settings and Switch
 * chapter, each drawn only for someone who has it (`shellPlaces`), and Start
 * a council, which anyone at a school can (#8757), as web's chapter menu
 * ends. A council's page leads with its Recruitment (#8788) and Chapters
 * (#8307), as web's council sidebar draws them after Messages.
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
  const { chapter } = useShellAccess();
  const doors = useChapterDoors();
  const { chapterId } = useAuthSession();
  const chapters = useListChapters();
  const selectChapter = useSelectChapter();
  const [switching, setSwitching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const several = memberships.length > 1;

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

  const doorRow = (door: ChapterDoor) => {
    const { place } = door;
    return (
      <Row
        key={door.key}
        size="base"
        lead={<Symbol name={door.symbol} tint={color.textMuted} />}
        title={door.label}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() => open(door.path)}
        // The place starts loading as the finger lands (#7607).
        onPressIn={place ? () => warmPlace(place) : undefined}
      />
    );
  };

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
        {doors.places.length > 0 ? (
          <Group>{doors.places.map(doorRow)}</Group>
        ) : null}
        <Group>
          {doors.settings ? doorRow(doors.settings) : null}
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
          <Row
            key="start-council"
            size="base"
            lead={<Symbol name="council" tint={color.textMuted} />}
            title={START_WORDS.startCouncil}
            trailing={
              <Symbol name="open" size="small" tint={color.textFaint} />
            }
            onOpen={() => open(START_COUNCIL_FLOW_PATH)}
          />
        </Group>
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
