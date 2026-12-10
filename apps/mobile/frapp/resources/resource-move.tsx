import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  RESOURCES_WORDS,
  matchingFolderChoices,
  moveChoiceNote,
  moveFolderChoices,
  placeNamer,
  useMoveDocuments,
  type FolderChoice,
  type ResourceDocumentRow,
  type ResourcesData,
} from "@repo/hooks";
import { MOVE_DOCUMENT_TITLE } from "@repo/hooks/document-library";
import { errorCopy } from "@repo/hooks/error-copy";
import { color, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { EmptyLine } from "../ui/states";
import { toast } from "../ui/toast";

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
      open={open}
      onClose={onClose}
      height="tall"
      title={
        files.length === 1
          ? MOVE_DOCUMENT_TITLE
          : RESOURCES_WORDS.moveMany(files.length)
      }
    >
      {open ? (
        <MoveList
          key={files.map((file) => file.id).join(",")}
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
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const move = useMoveDocuments();
  const folders = data.folderRows ?? [];
  const choices = moveFolderChoices(
    files,
    folders,
    data.viewer,
    RESOURCES_WORDS.top,
    data.index ? placeNamer(data.index) : undefined,
  );
  const shown = matchingFolderChoices(choices, query);

  const pick = (choice: FolderChoice) => {
    if (move.isPending) return;
    setError(null);
    move.mutate(
      { document_ids: files.map((file) => file.id), folder: choice.name },
      {
        onSuccess: () => {
          toast({ line: RESOURCES_WORDS.moved(choice.label) });
          onMoved?.();
          onClose();
        },
        onError: (failure) => setError(errorCopy(failure, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  if (choices.length === 0) {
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
          {shown.map((choice) => {
            const note = moveChoiceNote(files, folders, choice.name);
            return (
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
                meta={[choice.path, note].filter(Boolean).join(" · ") || undefined}
                onOpen={() => pick(choice)}
              />
            );
          })}
        </Group>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  inset: { paddingHorizontal: size.screenInset, gap: space[2] },
  failure: { ...text("meta"), color: color.bad },
});
