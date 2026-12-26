import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useChapterTiles } from "@repo/hooks";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  CHAPTER_TAB_WORDS,
  LOADING_WORDS,
  NEW_ACTION_LABELS,
  PHOTOS_COPY,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  START_WORDS,
} from "@repo/validation";
import { noteSize, type NoteSize } from "@repo/ui/phone/note";
import { Picture } from "@repo/ui/phone/drawing";
import type { PictureName } from "@repo/theme/pictures";
import { color, size, space } from "@repo/theme/phone";
import { tenantRowBody } from "@/lib/tenant-kind";
import { CouncilNotice } from "../council/council-notice";
import { ChapterMark } from "../shell/chapter-mark";
import { useChapterDoors } from "../shell/chapter-doors";
import {
  albumPath,
  DIRECTORY_INVITE_PATH,
  SHELL_PATHS,
  tabLabel,
} from "../shell/places";
import { useNewActionKeys } from "../shell/new-actions";
import { useShellNav } from "../shell/use-shell-nav";
import { START_COUNCIL_FLOW_PATH } from "../start/paths";
import type { BarMain } from "../ui/bar-main";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { PaperGrid } from "../ui/paper";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard, Skeleton, SkeletonNotes } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { useFirstStepsNote } from "./first-steps";
import { useNotes } from "./notes";
import { SwitchChapterSheet, useSwitchChapter } from "./switch-chapter";
import { ChapterTiles } from "./tiles";

/** How many notes are on the page; the rest are behind See all. */
const SHOWN = 2;

/**
 * The Chapter tab (#9142): every part of the chapter, each a tile that shows
 * what is in it now, then what needs the member, as notes, then its settings. The name switches chapters for someone in several. A council's
 * is the same page with its own places.
 *
 * The bar's button is Invite for someone who can, else Add photos.
 */
export function ChapterTab() {
  const open = useShellNav();
  const { chapter, places, access } = useShellLook();
  const council = access.kind === "council";
  const doors = useChapterDoors();
  const tiles = useChapterTiles({ places, access });
  const chapters = useSwitchChapter();
  const [switching, setSwitching] = useState(false);
  const notes = useNotes(open);
  const steps = useFirstStepsNote(open);

  const several = chapters.memberships.length > 1;
  const name = chapter?.name?.trim() || tabLabel("chapter", council);
  const invites = useNewActionKeys().includes("invite");
  const { albumId } = tiles.photos;
  const main: BarMain | null = invites
    ? {
        label: NEW_ACTION_LABELS.invite,
        symbol: "invite",
        onPress: () => open(DIRECTORY_INVITE_PATH),
      }
    : albumId
      ? {
          label: PHOTOS_COPY.addPhotos,
          symbol: "photos",
          onPress: () => open(albumPath(albumId, { add: true })),
        }
      : null;

  // What is under the notes waits for them, so it is drawn once in its place.
  const coming = [notes.state, steps.state].includes("coming");
  const waiting = [
    ...(steps.draw ? [steps.draw] : []),
    ...notes.due.map((note) => (size: NoteSize) => notes.drawDue(note, size)),
  ];
  const shown = waiting.slice(0, SHOWN);
  const more =
    waiting.length > SHOWN
      ? CHAPTER_TAB_WORDS.seeAll(waiting.length)
      : notes.ahead.length > 0
        ? CHANNELS_HOME_WORDS.remindersSet(notes.ahead.length)
        : null;
  // A council they are in is a door of its own on a chapter's page.
  const councils = council
    ? []
    : chapters.memberships.filter(
        (one) =>
          one.chapter.kind === "council" && one.chapter_id !== chapters.current,
      );

  return (
    <Screen
      bar={{ main }}
      refreshable
      header={
        <Header
          title={name}
          lead={
            <ChapterMark
              size="house"
              name={chapter?.name}
              logoUrl={chapter?.logo_url}
              branding={chapter?.branding}
            />
          }
          onTitle={several ? () => setSwitching(true) : undefined}
          titleOpens="pick"
          titleLabel={SHELL_WORDS.switchChapter}
        />
      }
    >
      <CouncilNotice />
      <View style={styles.page}>
        <ChapterTiles doors={doors.places} tiles={tiles} onOpenPath={open} />
        {coming ? (
          <Skeleton label={LOADING_WORDS.page(name)}>
            <SkeletonNotes />
          </Skeleton>
        ) : (
          <>
            {notes.state === "missing" ? (
              <ErrorCard
                title={CHANNELS_HOME_WORDS.needsYouFailed}
                error={notes.missing.error}
                retrying={notes.missing.retrying}
                onRetry={notes.missing.retry}
              />
            ) : null}
            {shown.length > 0 || more ? (
              <View style={styles.notes}>
                {shown.length > 0 ? (
                  <PaperGrid>
                    {shown.map((draw) => draw(noteSize(shown.length)))}
                  </PaperGrid>
                ) : null}
                {more ? (
                  <View style={styles.more}>
                    <Button
                      wide
                      track="See all that needs you"
                      label={more}
                      onPress={() => open(SHELL_PATHS.needsYou)}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            {councils.length > 0 ? (
              <Group>
                {councils.map((one) => (
                  <Row
                    key={one.chapter_id}
                    size="large"
                    track="Chapter tab council"
                    lead={
                      <ChapterMark
                        name={one.chapter.name}
                        branding={one.chapter.branding}
                      />
                    }
                    title={one.chapter.name}
                    meta={tenantRowBody(one) || undefined}
                    trailing={<Chevron />}
                    onOpen={() => void chapters.to(one.chapter_id)}
                  />
                ))}
              </Group>
            ) : null}
            <Group>
              {doors.settings ? (
                <DoorRow
                  key="settings"
                  picture="house"
                  title={SHELL_PLACE_NAMES.chapterSettings}
                  onOpen={() => open(doors.settings!.path)}
                />
              ) : null}
              <DoorRow
                key="start-council"
                picture="columns"
                title={START_WORDS.startCouncil}
                onOpen={() => open(START_COUNCIL_FLOW_PATH)}
              />
            </Group>
          </>
        )}
      </View>
      {notes.sheets}
      <SwitchChapterSheet
        open={switching}
        onClose={() => setSwitching(false)}
        chapters={chapters}
      />
    </Screen>
  );
}

const Chevron = () => (
  <Symbol name="open" size="small" tint={color.textFaint} />
);

function DoorRow({
  picture,
  title,
  onOpen,
}: {
  picture: PictureName;
  title: string;
  onOpen: () => void;
}) {
  return (
    <Row
      size="large"
      lead={<Picture name={picture} style={styles.picture} />}
      title={title}
      trailing={<Chevron />}
      onOpen={onOpen}
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6], paddingTop: space[3] },
  notes: { gap: space[3.5] },
  more: { paddingHorizontal: size.screenInset },
  picture: { width: size.faceLarge, height: size.faceLarge },
});
