import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  BACKWORK_UPLOAD_WORDS,
  FIRST_FILES_SHOWN,
  GROUPS_SHOWN,
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS as WORDS,
  backworkClassLabel,
  backworkClassLine,
  isResourcesDayOne,
  recentClasses,
  useBackworkClasses,
  useLastMeeting,
  useLastMeetingPlace,
  useNowDate,
  useResourcesTop,
  type BackworkLibrary,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesTopRow,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  folderAdds,
  type ResourcesAdds,
} from "@repo/hooks/resources-page-model";
import { EMPTY_PLACES, NEW_ACTION_LABELS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { asRoute } from "@/lib/href";
import { useKeepLastMeeting } from "@/lib/launch/kept-shell-provider";
import { backworkPath } from "../shell/places";
import { AddButton } from "@repo/ui/phone/add-button";
import { Group } from "@repo/ui/phone/group";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SkeletonClassCards, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { BackworkFailed } from "./backwork-failed";
import { MeetingTicket } from "./meeting-ticket";
import type { useResourceMenu } from "./resource-menu";
import {
  AllRow,
  FolderHeading,
  ResourceFileRow,
  ResourceFolderRow,
  openPlace,
} from "./resource-rows";
import { ResourcesBars, fileBars } from "./resources-bars";
import { ResourcesEmpty } from "./resources-empty";
import { Section } from "./section";
import { MeetingStack } from "@repo/ui/phone/day-ticket";
import { ClassStrip, PressedClassCard } from "@repo/ui/phone/class-card";

/**
 * Resources' own page on the phone, web's `resources/resources-top.tsx` in
 * its words and order: the last meeting, the classes someone added to last,
 * then the files, what is pinned and loose first and then each folder with
 * the last few that changed in it.
 */
export function ResourcesTopView({
  index,
  data,
  menu,
  backwork,
  adds,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** Null for a member with no Backwork. */
  backwork: BackworkLibrary | null;
  adds: ResourcesAdds;
}) {
  const now = useNowDate();
  const startsMinutes = adds.minutes.length > 0;
  const last = useLastMeetingPlace(
    useLastMeeting(index, now, { still: !data.index, writes: startsMinutes }),
    useKeepLastMeeting(),
    data.stuck,
  );
  const { row: meeting, all, place, tell } = last;
  if (last.holds) return <ResourcesBars />;
  return (
    <View style={styles.page}>
      {last.shown || startsMinutes ? (
        <Section
          title={MINUTES_LIST_WORDS.lastMeeting}
          add={
            <AddButton
              label={NEW_ACTION_LABELS.newMinutes}
              adds={adds.minutes}
            />
          }
          action={
            all ? (
              <LinkButton
                opens
                label={MINUTES_LIST_WORDS.allMeetings}
                onPress={() => openPlace(all.key)}
              />
            ) : undefined
          }
        >
          {meeting ? (
            <View onLayout={(event) => tell(event.nativeEvent.layout.height)}>
              <MeetingStack>
                <MeetingTicket row={meeting} index={index} menu={menu} />
              </MeetingStack>
            </View>
          ) : last.shown ? (
            <SkeletonTicket meeting height={place ?? undefined} />
          ) : last.failed ? (
            <ErrorCard
              title={MINUTES_LIST_WORDS.cantLoad}
              onRetry={last.reread}
            />
          ) : (
            <EmptyLine line={EMPTY_PLACES.minutes.line} />
          )}
        </Section>
      ) : null}
      {backwork ? (
        <TopBackwork backwork={backwork} adds={adds.backwork} />
      ) : null}
      <Files
        index={index}
        data={data}
        menu={menu}
        meetingsApart={last.shown}
        adds={adds.files}
      />
    </View>
  );
}

/** The classes someone added to last, and the way to all of them. */
export function TopBackwork({
  backwork,
  adds,
}: {
  backwork: BackworkLibrary;
  adds: ResourcesAdds["backwork"];
}) {
  const classes = useBackworkClasses(backwork.rows);
  return (
    <Section
      title={WORDS.backwork}
      add={<AddButton label={BACKWORK_UPLOAD_WORDS.title} adds={adds} />}
      action={
        classes.length > 0 || !backwork.rows ? (
          <LinkButton
            opens
            label={WORDS.allClasses}
            onPress={() => router.push(asRoute(backworkPath()))}
          />
        ) : undefined
      }
    >
      {backwork.failed ? (
        <BackworkFailed library={backwork} />
      ) : !backwork.rows ? (
        <SkeletonClassCards />
      ) : classes.length === 0 ? (
        <EmptyLine line={EMPTY_PLACES.backwork.line} />
      ) : (
        <ClassStrip label={WORDS.backwork}>
          {recentClasses(classes).map((entry) => (
            <PressedClassCard
              key={entry.key}
              track="Class in Backwork"
              label={backworkClassLabel(entry)}
              code={entry.code}
              name={entry.about ?? undefined}
              line={backworkClassLine(entry)}
              color={entry.color}
              onOpen={() => router.push(asRoute(backworkPath(entry.key)))}
            />
          ))}
        </ClassStrip>
      )}
    </Section>
  );
}

function Files({
  index,
  data,
  menu,
  meetingsApart,
  adds,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** The last meeting is on the page, with the way to all of them. */
  meetingsApart: boolean;
  adds: ResourcesAdds["files"];
}) {
  const top = useResourcesTop(index, { still: !data.index, meetingsApart });
  const [allFirst, setAllFirst] = useKeptView("resources:first", false);
  const [allGroups, setAllGroups] = useKeptView("resources:folders", false);
  const first = allFirst ? top.first : top.first.slice(0, FIRST_FILES_SHOWN);
  const groups = allGroups ? top.groups : top.groups.slice(0, GROUPS_SHOWN);

  const rowOf = (row: ResourcesTopRow) =>
    row.type === "folder" ? (
      <ResourceFolderRow
        key={`folder-${row.place.key}`}
        place={row.place}
        audience={data.audience}
        pinned={row.pinned}
        entries={menu.folderEntries(row.place)}
      />
    ) : (
      <ResourceFileRow
        key={`file-${row.doc.id}`}
        doc={row.doc}
        where={row.where}
        pinned={row.pinned}
        entries={menu.fileEntries(index, row.doc)}
        onOpen={() => menu.openFile(row.doc)}
      />
    );
  const starred = top.starred.length + top.starredComing;
  const nothing = first.length + starred + groups.length === 0;
  const headed = first.length + groups.length + adds.length > 0;
  if (nothing && !headed && !isResourcesDayOne(index)) return null;
  // With nothing pinned or loose the first folder is right under the word.
  return (
    <View style={styles.files}>
      {headed ? (
        <Section
          title={WORDS.files}
          count={top.count || undefined}
          add={<AddButton label={WORDS.addFiles} adds={adds} />}
        >
          {first.length > 0 ? (
            <Group>
              {first.map(rowOf)}
              {first.length < top.first.length ? (
                <AllRow
                  track="Show all files in Resources"
                  words={WORDS.showAll(top.first.length)}
                  here
                  onOpen={() => setAllFirst(true)}
                />
              ) : null}
            </Group>
          ) : null}
        </Section>
      ) : null}
      {nothing ? <ResourcesEmpty viewer={data.viewer} /> : null}
      {starred > 0 ? (
        <Section title={WORDS.starred} count={starred}>
          <Group>
            {top.starred.map(rowOf)}
            {fileBars(top.starredComing)}
          </Group>
        </Section>
      ) : null}
      {groups.map(({ place, pinned, files, all }) => (
        <View key={place.key}>
          <FolderHeading
            place={place}
            audience={data.audience}
            pinned={pinned}
            entries={menu.folderEntries(place)}
            add={folderAdds(place, data, menu.uploadTo)}
          />
          {files.length > 0 ? (
            <Group>
              {files.map(({ doc, where }) => (
                <ResourceFileRow
                  key={doc.id}
                  doc={doc}
                  where={where}
                  entries={menu.fileEntries(index, doc)}
                  onOpen={() => menu.openFile(doc)}
                />
              ))}
              {all !== null ? (
                <AllRow
                  track="Show all files in a folder"
                  words={WORDS.showAll(all)}
                  onOpen={() => openPlace(place.key)}
                />
              ) : null}
            </Group>
          ) : null}
        </View>
      ))}
      {groups.length < top.groups.length ? (
        <View style={styles.all}>
          <LinkButton
            track="Show all folders"
            label={WORDS.showAllFolders(top.groups.length)}
            onPress={() => setAllGroups(true)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
  files: { gap: space[1.5] },
  all: { alignItems: "center", paddingTop: space[2] },
});
