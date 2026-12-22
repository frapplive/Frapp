import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  RESOURCES_WORDS,
  SEARCH_SHOWN,
  resourceFileMeta,
  searchResources,
  type ResourceDocumentRow,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import type { LibraryDocument } from "@repo/hooks/document-library";
import { useKeptView } from "@repo/hooks/kept-view";
import { formatChangedDay } from "@repo/formatting";
import { nothingForLine } from "@repo/validation";
import { size, space } from "../theme";
import { SearchField } from "../ui/field";
import { Group } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import type { useResourceMenu } from "./resource-menu";
import { ResourceFileRow } from "./resource-rows";

/** The field over Documents and over a place: web's `ResourcesSearchField`. */
export function ResourcesSearchField({
  index,
  place,
  value,
  onChange,
}: {
  index: ResourcesIndex;
  place: ResourcesPlace | null;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <SearchField
        value={value}
        onChange={onChange}
        placeholder={
          place
            ? RESOURCES_WORDS.searchIn(place.label)
            : RESOURCES_WORDS.searchAll(index.documents.length)
        }
      />
    </View>
  );
}

/**
 * A search (R4Search, 3C4 #7296): web's `resources/resources-search.tsx`.
 * Each result says what it is and where it lives, then when it changed.
 */
export function ResourcesSearch({
  index,
  library,
  place,
  query,
  menu,
  now,
}: {
  index: ResourcesIndex;
  library: readonly LibraryDocument<ResourceDocumentRow>[] | null;
  place: ResourcesPlace | null;
  query: string;
  menu: ReturnType<typeof useResourceMenu>;
  now: Date;
}) {
  // Show all holds for the search it was pressed on.
  const search = `${place?.key ?? ""}\u0000${query.trim()}`;
  const [allFor, setAllFor] = useKeptView<string | null>("resources:all", null);
  // Once per query, not per render: a search over a library of thousands
  // takes tens of milliseconds, and the field's keys must not wait on it.
  const rows = useMemo(
    () => (library ? searchResources(index, library, query, place) : []),
    [index, library, query, place],
  );
  if (rows.length === 0) {
    return <EmptyLine line={nothingForLine(query.trim())} />;
  }
  const shown = allFor === search ? rows : rows.slice(0, SEARCH_SHOWN);
  return (
    <View style={styles.section}>
      <SectionHeader
        title={RESOURCES_WORDS.resultCount(rows.length)}
        count={RESOURCES_WORDS.newestFirst}
        action={
          rows.length > shown.length ? (
            <LinkButton
              track="resources-search: show all"
              label={RESOURCES_WORDS.showAll(rows.length)}
              onPress={() => setAllFor(search)}
            />
          ) : undefined
        }
      />
      <Group>
        {shown.map((row) => {
          const when = formatChangedDay(row.changedAt, now);
          const meta = resourceFileMeta(row.kind, row.where);
          return (
            <ResourceFileRow
              key={row.doc.id}
              doc={row.doc}
              kind={row.kind}
              meta={when ? `${meta} · ${when}` : meta}
              entries={menu.fileEntries(index, row.doc)}
              onOpen={() => menu.openFile(row.doc)}
            />
          );
        })}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { paddingHorizontal: size.screenInset },
  section: { gap: space[1] },
});
