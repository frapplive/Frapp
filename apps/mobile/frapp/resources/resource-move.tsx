import { StyleSheet, Text, View } from "react-native";
import {
  RESOURCES_WORDS,
  useMoveDocuments,
  type ResourceDocumentRow,
  type ResourcesData,
} from "@repo/hooks";
import {
  moveFilesKey,
  moveResourceTitle,
  useMoveResource,
} from "@repo/hooks/use-resource-dialogs";
import { color, space, text } from "../theme";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { EmptyLine } from "../ui/states";
import { RESOURCE_TOASTS } from "./resource-dialogs";

/**
 * Move on the phone (3C6, #7298): web's `resources/resource-move.tsx` as a
 * sheet, one pick. A search line, then the places the member may put the
 * files, each saying what moving there does to who sees them before it is
 * picked. Picking moves.
 */
export function MoveResourceSheet({
  files,
  data,
  onClose,
  onMoved,
}: {
  files: readonly ResourceDocumentRow[];
  data: ResourcesData;
  onClose: () => void;
  onMoved?: () => void;
}) {
  const open = files.length > 0;
  return (
    <Sheet
      track="resource-move: move resource title"
      open={open}
      onClose={onClose}
      height="tall"
      title={moveResourceTitle(files)}
    >
      {open ? (
        <MoveList
          key={moveFilesKey(files)}
          files={files}
          data={data}
          onClose={onClose}
          onMoved={onMoved}
        />
      ) : null}
    </Sheet>
  );
}

function MoveList({
  files,
  data,
  onClose,
  onMoved,
}: {
  files: readonly ResourceDocumentRow[];
  data: ResourcesData;
  onClose: () => void;
  onMoved?: () => void;
}) {
  const { query, setQuery, error, nowhere, shown, meta, pick } =
    useMoveResource({
      files,
      data,
      onClose,
      onMoved,
      move: useMoveDocuments(),
      toasts: RESOURCE_TOASTS,
    });

  if (nowhere) {
    return <EmptyLine line={RESOURCES_WORDS.nowhereToMove} />;
  }
  return (
    <View style={styles.body}>
      <View style={styles.inset}>
        <SearchField
          size="base"
          value={query}
          onChange={setQuery}
          placeholder={RESOURCES_WORDS.searchFolders}
        />
        {error ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {error}
          </Text>
        ) : null}
      </View>
      {shown.length === 0 ? (
        <EmptyLine line={RESOURCES_WORDS.noFolderMatches} />
      ) : (
        <Group>
          {shown.map((choice) => (
            <Row
              key={choice.name ?? "top"}
              lead={
                <Face
                  name={null}
                  shape="thing"
                  size="medium"
                  symbol={choice.name === null ? "document" : "folder"}
                />
              }
              title={choice.label}
              meta={meta(choice)}
              onOpen={() => pick(choice)}
            />
          ))}
        </Group>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  inset: { gap: space[2] },
  failure: { ...text("meta"), color: color.bad },
});
