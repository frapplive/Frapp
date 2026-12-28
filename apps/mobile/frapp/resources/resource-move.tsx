import { StyleSheet, View } from "react-native";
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
import { space } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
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
  const { query, setQuery, failure, retry, nowhere, shown, meta, pick } =
    useMoveResource({
      files,
      data,
      onClose,
      onMoved,
      move: useMoveDocuments(),
      toasts: RESOURCE_TOASTS,
    });
  useFailureToast(failure, { track: "resource-move: move failed", retry });

  if (nowhere) {
    return <EmptyLine line={RESOURCES_WORDS.nowhereToMove} />;
  }
  return (
    <View style={styles.body}>
      <View style={styles.inset}>
        <SheetSearch
          value={query}
          onChange={setQuery}
          placeholder={RESOURCES_WORDS.searchFolders}
        />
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
                  symbol={choice.name === null ? "home" : "folder"}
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
});
