import { MEETING_NOTES_COPY } from "@repo/validation";
import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  MINUTES_LIST_WORDS,
  documentChangedAt,
  minutesRowOpening,
  resourceFileRowMeta,
  useNowDate,
  type MinutesList,
  type MinutesListRow,
  type ResourcesData,
  type ResourcesIndex,
  type MinutesReads,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { asRoute } from "@/lib/href";
import { eventPath, minutesPath } from "../shell/places";
import { space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import { minutesOpeningRoute } from "./open-file";
import type { useResourceMenu } from "./resource-menu";
import { FileLead, ResourceFileRow, ResourceFolderRow } from "./resource-rows";

/**
 * Resources › Minutes on the phone (3C10 + 3B10, #7302 and #7284; board
 * R7Find): web's `resources/resources-minutes.tsx`, in its words and
 * order. Not posted yet, then Posted, each newest meeting first with the
 * day in its title, then whatever else sits in the folder. Its filter is
 * the header's Filter and its search the field over it, both on
 * `resources-screen.tsx`.
 *
 * A tap opens posted minutes on their meeting's screen (3B2) and a draft
 * in the one-page editor (3B6); a long press opens Resources' one menu on
 * posted minutes. A meeting with none yet opens its screen, and Write
 * minutes starts them there and then.
 */
export function ResourcesMinutes({
  list,
  index,
  data,
  menu,
  filtered,
  onClearFilter,
  reads,
  reread,
}: {
  list: MinutesList;
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** A search or a filter is narrowing the list. */
  filtered: boolean;
  onClearFilter: () => void;
  /** Whether drafts and minutes to write are read yet. */
  reads: MinutesReads;
  /** Reads the list again: Write minutes found them already started. */
  reread: () => void;
}) {
  const now = useNowDate();
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState<string | null>(null);

  // One start at a time: a second tap while one is out would start a
  // second set of minutes.
  const write = async (row: Extract<MinutesListRow, { kind: "to-write" }>) => {
    if (starting) return;
    setStarting(row.key);
    try {
      const started = await minutes.start({ kind: "event", event: row.event });
      router.push(asRoute(minutesPath(started.id)));
    } catch (error) {
      // Someone else started them: read again, and the offer leaves.
      if (error instanceof MinutesStartError && error.alreadyStarted) reread();
      errorToast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : failureLine(error, MEETING_NOTES_COPY.startFailed),
        track: "resources-minutes: message",
      });
    } finally {
      setStarting(null);
    }
  };

  const rowOf = (row: MinutesListRow) =>
    row.kind === "to-write" ? (
      <Row
        key={row.key}
        lead={<FileLead doc={{}} kind="minutes" />}
        title={row.title}
        meta={row.meta}
        onOpen={() => router.push(asRoute(eventPath(row.event.id)))}
        trailing={
          <Button
            size="small"
            variant="main"
            label={MINUTES_LIST_WORDS.writeMinutes}
            pending={starting === row.key}
            onPress={() => void write(row)}
          />
        }
      />
    ) : (
      <Row
        key={row.key}
        lead={<FileLead doc={{}} kind="minutes" />}
        title={row.title}
        meta={row.meta}
        detail={row.gist ?? undefined}
        onOpen={() =>
          router.push(asRoute(minutesOpeningRoute(minutesRowOpening(row))))
        }
        menu={
          row.kind === "posted" ? menu.fileEntries(index, row.doc) : undefined
        }
        menuAs="sheet"
        more
      />
    );

  const shown =
    list.notPosted.length +
    list.posted.length +
    list.series.length +
    list.folders.length +
    list.files.length;
  return (
    <>
      {shown > 0 ? null : filtered ? (
        <NothingFound
          query=""
          line={MINUTES_LIST_WORDS.noMatches}
          label={MINUTES_LIST_WORDS.clearFilter}
          onClear={onClearFilter}
        />
      ) : reads === "failed" ? (
        <ErrorCard title={MINUTES_LIST_WORDS.cantLoad} onRetry={reread} />
      ) : reads === "waiting" ? (
        <Skeleton label={MINUTES_LIST_WORDS.loading}>
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </Skeleton>
      ) : (
        <EmptyPlace place="minutes" />
      )}

      {list.notPosted.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_LIST_WORDS.notPosted}
            count={list.notPosted.length}
          />
          <Group>{list.notPosted.map(rowOf)}</Group>
        </View>
      ) : null}

      {list.posted.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_LIST_WORDS.posted}
            count={list.posted.length}
          />
          <Group>{list.posted.map(rowOf)}</Group>
        </View>
      ) : null}

      {/* Each series folder keeps its row and its menu (rename, who can
          see), and opens the list for that series alone. */}
      {list.series.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_LIST_WORDS.series}
            count={list.series.length}
          />
          <Group>
            {list.series.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                showAudience={false}
                entries={menu.folderEntries(place)}
              />
            ))}
          </Group>
        </View>
      ) : null}

      {/* Whatever else is in the folder, so nothing in it disappears. */}
      {list.folders.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_LIST_WORDS.folders}
            count={list.folders.length}
          />
          <Group>
            {list.folders.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                showAudience={false}
                entries={menu.folderEntries(place)}
              />
            ))}
          </Group>
        </View>
      ) : null}

      {list.files.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={MINUTES_LIST_WORDS.files}
            count={list.files.length}
          />
          <Group>
            {list.files.map((doc) => (
              <ResourceFileRow
                key={doc.id}
                doc={doc}
                meta={resourceFileRowMeta(
                  fileKind(doc),
                  documentChangedAt(doc),
                  now,
                )}
                entries={menu.fileEntries(index, doc)}
                onOpen={() => menu.openFile(doc)}
              />
            ))}
          </Group>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[1] },
});
