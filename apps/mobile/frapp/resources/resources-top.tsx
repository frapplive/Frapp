import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  CHANGED_LATELY_SHOWN,
  RESOURCES_WORDS,
  burstTitle,
  changedRowWhen,
  documentChangedAt,
  resourceFileMeta,
  resourceFileRowMeta,
  resourcesTop,
  useDocumentStars,
  useNowDate,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { useKeptView } from "@repo/hooks/kept-view";
import { space } from "@repo/theme/phone";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import type { useResourceMenu } from "./resource-menu";
import {
  FileLead,
  ResourceFileRow,
  ResourceFolderRow,
  RowArrow,
  openPlace,
} from "./resource-rows";

/**
 * The top of Documents on the phone (R4Phones): web's
 * `resources/resources-top.tsx`, in its order and words. Pinned, your own
 * Starred, Changed lately with Show all, the first level's folders, and any
 * file at the top.
 * A row's meta line says its kind and when, as the board draws it; a burst
 * says where, and opens its folder.
 */
export function ResourcesTopView({
  index,
  data,
  menu,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
}) {
  const now = useNowDate();
  const stars = useDocumentStars().data;
  const top = useMemo(
    () => resourcesTop(index, now, stars),
    [index, now, stars],
  );
  const [allChanged, setAllChanged] = useKeptView("resources:changed", false);
  const changed = allChanged
    ? top.changed
    : top.changed.slice(0, CHANGED_LATELY_SHOWN);

  return (
    <>
      {(
        [
          ["pinned", RESOURCES_WORDS.pinned, top.pinned],
          ["starred", RESOURCES_WORDS.starred, top.starred],
        ] as const
      ).map(([key, title, rows]) =>
        rows.length > 0 ? (
          <View key={key} style={styles.section}>
            <SectionHeader title={title} count={rows.length} />
            <Group>
              {rows.map((row) =>
                row.type === "folder" ? (
                  <ResourceFolderRow
                    key={`folder-${row.place.key}`}
                    place={row.place}
                    audience={data.audience}
                    entries={menu.folderEntries(row.place)}
                  />
                ) : (
                  <ResourceFileRow
                    key={`file-${row.doc.id}`}
                    doc={row.doc}
                    meta={resourceFileMeta(fileKind(row.doc), row.where)}
                    entries={menu.fileEntries(index, row.doc)}
                    onOpen={() => menu.openFile(row.doc)}
                  />
                ),
              )}
            </Group>
          </View>
        ) : null,
      )}

      {top.changed.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={RESOURCES_WORDS.changedLately}
            action={
              top.changed.length > CHANGED_LATELY_SHOWN ? (
                <LinkButton
                  track="resources-top: show fewer"
                  label={
                    allChanged
                      ? RESOURCES_WORDS.showFewer
                      : RESOURCES_WORDS.showAll(top.changed.length)
                  }
                  onPress={() => setAllChanged(!allChanged)}
                />
              ) : undefined
            }
          />
          <Group>
            {changed.map((row) =>
              row.type === "file" ? (
                <ResourceFileRow
                  key={`file-${row.doc.id}`}
                  doc={row.doc}
                  kind={row.kind}
                  meta={resourceFileRowMeta(row.kind, row.changedAt, now)}
                  entries={menu.fileEntries(index, row.doc)}
                  onOpen={() => menu.openFile(row.doc)}
                />
              ) : (
                <Row
                  key={`burst-${row.folderKey}-${row.kind}-${row.changedAt}`}
                  lead={<FileLead doc={row.docs[0]!} kind={row.kind} />}
                  title={burstTitle(row)}
                  meta={`${row.where} · ${changedRowWhen(row, now)}`}
                  trailing={<RowArrow />}
                  onOpen={() => openPlace(row.folderKey)}
                />
              ),
            )}
          </Group>
        </View>
      ) : null}

      {top.folders.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={RESOURCES_WORDS.folders}
            count={top.folders.length}
          />
          <Group>
            {top.folders.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                entries={menu.folderEntries(place)}
              />
            ))}
          </Group>
        </View>
      ) : null}

      {top.files.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={RESOURCES_WORDS.files}
            count={top.files.length}
          />
          <Group>
            {top.files.map((doc) => (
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
