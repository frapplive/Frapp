import { StyleSheet, View } from "react-native";
import {
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS as WORDS,
  useNowDate,
  useResourcesSearch,
  type BackworkLibrary,
  type ResourceSearchLibrary,
  type ResourcesIndex,
  type ResourcesPlace,
  type SearchedKind,
} from "@repo/hooks";
import { space } from "@repo/theme/phone";
import { NothingFound } from "@repo/ui/phone/empty-place";
import { Group } from "@repo/ui/phone/group";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { BackworkRows, type BackworkMenu } from "./backwork-rows";
import { BackworkFailed } from "./backwork-failed";
import { MeetingTicket } from "./meeting-ticket";
import type { useResourceMenu } from "./resource-menu";
import { ResourceFileRow } from "./resource-rows";
import { ResourcesFoundBars } from "./resources-bars";
import { Section } from "./section";
import { MeetingStack } from "@repo/ui/phone/day-ticket";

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
  library: ResourceSearchLibrary;
  place: ResourcesPlace | null;
  query: string;
  menu: ReturnType<typeof useResourceMenu>;
  /** What the search reads too, for a member with Backwork, over everything. */
  backwork: { library: BackworkLibrary; menu: BackworkMenu } | null;
  /** Empties the field: a search that found nothing offers it. */
  onClear: () => void;
}) {
  const found = useResourcesSearch({
    index,
    library,
    place,
    query,
    backwork: backwork?.library ?? null,
    now: useNowDate(),
  });
  const { files, meetings } = found;
  if (found.empty === "waiting") return <ResourcesFoundBars />;
  if (found.empty) return <NothingFound query={query} onClear={onClear} />;
  const allLink = ({ count, showAll }: SearchedKind<unknown>) =>
    showAll ? (
      <LinkButton
        track="resources-search: show all"
        label={WORDS.showAll(count)}
        onPress={showAll}
      />
    ) : undefined;
  return (
    <View style={styles.page}>
      {found.failed ? (
        <ErrorCard
          title={WORDS.cantLoadFiles}
          error={found.failed.error}
          retrying={found.failed.retrying}
          onRetry={found.failed.retry}
        />
      ) : null}
      {files.count > 0 ? (
        <Section
          title={WORDS.files}
          count={files.count}
          action={allLink(files)}
        >
          <Group>
            {files.rows.map(({ doc, where }) => (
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
      {meetings.count > 0 ? (
        <Section
          title={MINUTES_LIST_WORDS.meetings}
          count={meetings.count}
          action={allLink(meetings)}
        >
          <MeetingStack>
            {meetings.rows.map((row) => (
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
      {found.backworkFailed && backwork ? (
        <Section title={WORDS.backwork}>
          <BackworkFailed library={backwork.library} />
        </Section>
      ) : null}
      {backwork && found.backwork.count > 0 ? (
        <Section
          title={WORDS.backwork}
          count={found.backwork.count}
          action={allLink(found.backwork)}
        >
          <BackworkRows rows={found.backwork.rows} menu={backwork.menu} />
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ page: { gap: space[6] } });
