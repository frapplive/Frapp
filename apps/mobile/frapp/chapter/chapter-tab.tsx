import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useChapterTiles } from "@repo/hooks";
import { useCouncilNext } from "@repo/hooks/council-calendar";
import { useCouncilTiles } from "@repo/hooks/council-tiles";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  CHAPTER_TAB_WORDS,
  LOADING_WORDS,
  hasCouncilCalendar,
  NEW_ACTION_LABELS,
  PHOTOS_COPY,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  START_WORDS,
} from "@repo/validation";
import { Picture } from "@repo/ui/phone/drawing";
import type { PictureName } from "@repo/theme/pictures";
import { size, space } from "@repo/theme/phone";
import { tenantRowBody } from "@repo/hooks/tenant-kind";
import { CouncilNotice } from "../council/council-notice";
import { CouncilNextTicket } from "../council/next-ticket";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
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
import type { BarMain } from "@repo/ui/phone/bar-main";
import { Button } from "@repo/ui/phone/button";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonTasks,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { useFirstStepsCard } from "./first-steps";
import { useNeedsCards } from "./needs-cards";
import { SwitchChapterSheet, useSwitchChapter } from "./switch-chapter";
import { ChapterTiles } from "./tiles";
import { TaskStack } from "@repo/ui/phone/task-card";

/** How many cards are on the page; the rest are behind See all. */
const SHOWN = 2;

/**
 * The Chapter tab (#9142): every part of the chapter, each a tile that shows
 * what is in it now, then what needs the member, as cards, then its settings. The name switches chapters for
 * someone in several. A council's is the same page with its own places, under
 * its event that is on or next.
 *
 * The bar's button is Invite for someone who can, else Add photos.
 */
export function ChapterTab() {
  const open = useShellNav();
  const { chapter, places, access } = useShellLook();
  const council = access.kind === "council";
  const doors = useChapterDoors();
  const tiles = useChapterTiles({ places, access });
  const councilTiles = useCouncilTiles(access);
  const next = useCouncilNext({
    enabled: hasCouncilCalendar(access),
    counted: true,
  });
  const chapters = useSwitchChapter();
  const [switching, setSwitching] = useState(false);
  const needs = useNeedsCards(open);
  const steps = useFirstStepsCard(open);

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

  // What is under the cards waits for them, so it is drawn once in its place.
  const coming = [needs.state, steps.state].includes("coming");
  const waiting = [
    ...(steps.card ? [steps.card] : []),
    ...needs.due.map(needs.drawDue),
  ];
  const shown = waiting.slice(0, SHOWN);
  const more =
    waiting.length > SHOWN
      ? CHAPTER_TAB_WORDS.seeAll(waiting.length)
      : needs.ahead.length > 0
        ? CHANNELS_HOME_WORDS.remindersSet(needs.ahead.length)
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
              size="large"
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
        {next.state === "coming" ? (
          <Skeleton label={LOADING_WORDS.page(name)}>
            <SkeletonTicket next />
            <SkeletonTasks />
          </Skeleton>
        ) : (
          <>
            <CouncilNextTicket row={next.row} here={next.here} />
            <ChapterTiles
              doors={doors.places}
              tiles={tiles}
              council={council ? councilTiles : undefined}
              onOpenPath={open}
            />
            {coming ? (
              <Skeleton label={LOADING_WORDS.page(name)}>
                <SkeletonTasks />
              </Skeleton>
            ) : (
              <>
                {needs.state === "missing" ? (
                  <ErrorCard
                    title={CHANNELS_HOME_WORDS.needsYouFailed}
                    error={needs.missing.error}
                    retrying={needs.missing.retrying}
                    onRetry={needs.missing.retry}
                  />
                ) : null}
                {shown.length > 0 || more ? (
                  <View style={styles.needs}>
                    {shown.length > 0 ? <TaskStack>{shown}</TaskStack> : null}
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
                        trailing={<RowArrow />}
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
          </>
        )}
      </View>
      {needs.sheets}
      <SwitchChapterSheet
        open={switching}
        onClose={() => setSwitching(false)}
        chapters={chapters}
      />
    </Screen>
  );
}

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
      trailing={<RowArrow />}
      onOpen={onOpen}
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6], paddingTop: space[3] },
  needs: { gap: space[3.5] },
  more: { paddingHorizontal: size.screenInset },
  picture: { width: size.faceLarge, height: size.faceLarge },
});
