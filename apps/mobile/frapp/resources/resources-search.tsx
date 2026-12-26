import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS as WORDS,
  SEARCH_SHOWN,
  searchResources,
  useBackworkFound,
  useMinutesFound,
  useNowDate,
  type BackworkLibrary,
  type ResourceDocumentRow,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import {
  isMinutesDocument,
  type LibraryDocument,
} from "@repo/hooks/document-library";
import { useKeptShowAll } from "@repo/hooks/kept-view";
import { space } from "@repo/theme/phone";
import { MeetingStack } from "../ui/day-ticket";
import { NothingFound } from "../ui/empty-place";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { BackworkRows, type BackworkMenu } from "./backwork-rows";
import { MeetingTicket } from "./meeting-ticket";
import type { useResourceMenu } from "./resource-menu";
import { ResourceFileRow } from "./resource-rows";
import { Section } from "./section";

/**
 * A search of Resources, or of one folder, web's
 * `resources/resources-search.tsx`: its files, its meetings and its backwork,
 * each as it is drawn everywhere else.
 */
export function ResourcesSearch({
  index,
  library,
  place,
  query,
  menu,
  backwork,
  onClear,
}: {
  index: ResourcesIndex;
  library: readonly LibraryDocument<ResourceDocumentRow>[] | null;
  place: ResourcesPlace | null;
  query: string;
  menu: ReturnType<typeof useResourceMenu>;
  /** What the search reads too, for a member with Backwork, over everything. */
  backwork: { library: BackworkLibrary; menu: BackworkMenu } | null;
  /** Empties the field: a search that found nothing offers it. */
  onClear: () => void;
}) {
  const now = useNowDate();
  const shown = `${place?.key ?? ""}\u0000${query.trim()}`;
  const [allFiles, showAllFiles] = useKeptShowAll("resources:all", shown);
  const [allMeetings, showAllMeetings] = useKeptShowAll(
    "resources:all-meetings",
    shown,
  );
  const [allBackwork, showAllBackwork] = useKeptShowAll(
    "resources:all-backwork",
    shown,
  );
  // Once per query, not per render: a search over a library of thousands
  // takes tens of milliseconds, and the field's keys must not wait on it.
  const { files, minutes } = useMemo(() => {
    const found = library ? searchResources(index, library, query, place) : [];
    return {
      files: found.filter(({ doc }) => !isMinutesDocument(doc)),
      minutes: found.map(({ doc }) => doc).filter(isMinutesDocument),
    };
  }, [index, library, query, place]);
  const meetings = useMinutesFound(minutes, query, now);
  const classes = useBackworkFound(backwork?.library.rows ?? null, query);
  const coming =
    !!backwork && !backwork.library.rows && !backwork.library.failed;
  if (files.length + meetings.length + classes.length === 0) {
    return coming ? (
      <EmptyLine line="" waiting />
    ) : (
      <NothingFound query={query} onClear={onClear} />
    );
  }
  const some = <T,>(rows: readonly T[], all: boolean) =>
    all ? rows : rows.slice(0, SEARCH_SHOWN);
  const allLink = (rows: readonly unknown[], all: boolean, show: () => void) =>
    !all && rows.length > SEARCH_SHOWN ? (
      <LinkButton
        track="resources-search: show all"
        label={WORDS.showAll(rows.length)}
        onPress={show}
      />
    ) : undefined;
  return (
    <View style={styles.page}>
      {files.length > 0 ? (
        <Section
          title={WORDS.files}
          count={files.length}
          action={allLink(files, allFiles, showAllFiles)}
        >
          <Group>
            {some(files, allFiles).map(({ doc, where }) => (
              <ResourceFileRow
                key={doc.id}
                doc={doc}
                where={where}
                entries={menu.fileEntries(index, doc)}
                onOpen={() => menu.openFile(doc)}
              />
            ))}
          </Group>
        </Section>
      ) : null}
      {meetings.length > 0 ? (
        <Section
          title={MINUTES_LIST_WORDS.meetings}
          count={meetings.length}
          action={allLink(meetings, allMeetings, showAllMeetings)}
        >
          <MeetingStack>
            {some(meetings, allMeetings).map((row) => (
              <MeetingTicket
                key={row.key}
                row={row}
                index={index}
                menu={menu}
              />
            ))}
          </MeetingStack>
        </Section>
      ) : null}
      {backwork && classes.length > 0 ? (
        <Section
          title={WORDS.backwork}
          count={classes.length}
          action={allLink(classes, allBackwork, showAllBackwork)}
        >
          <BackworkRows
            rows={some(classes, allBackwork)}
            menu={backwork.menu}
          />
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ page: { gap: space[6] } });
