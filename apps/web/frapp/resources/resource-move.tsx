"use client";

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
import { Dialog } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { SearchField } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { RESOURCE_TOASTS } from "./resource-dialogs";

/**
 * Move (3C6, #7298): one file, or the files selected in a folder, into
 * another folder or the top. A searchable list of the places the member may
 * put them (Cursor's and Descript's folder pickers on Mobbin), each saying
 * what moving there does to who sees them (`moveAccessNote`) before it is
 * picked. Picking moves: there is no second button.
 *
 * A copy from the connected Drive folder is never offered a Move; if the API
 * refuses one anyway, its words show in the error toast.
 */
export function MoveResourceDialog({
  files,
  data,
  onClose,
  onMoved,
}: {
  /** What moves; empty while the dialog is shut. */
  files: readonly ResourceDocumentRow[];
  data: ResourcesData;
  onClose: () => void;
  onMoved?: () => void;
}) {
  const open = files.length > 0;
  return (
    <Dialog
      track="resource-move: move resource title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={moveResourceTitle(files)}
      line={files.length === 1 ? files[0]!.title : undefined}
      size="wide"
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
    </Dialog>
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
    <div className="fr:flex fr:flex-col fr:gap-3">
      <SearchField
        size="base"
        autoFocus
        value={query}
        onChange={setQuery}
        placeholder={RESOURCES_WORDS.searchFolders}
      />
      <div
        aria-label={RESOURCES_WORDS.moveTo}
        role="group"
        className="fr:max-h-picker-list fr:overflow-y-auto"
      >
        {shown.length === 0 ? (
          <EmptyLine line={RESOURCES_WORDS.noFolderMatches} />
        ) : (
          <Group>
            {shown.map((choice) => (
              <div
                key={choice.name ?? "top"}
                className="fr:border-t fr:border-line fr:first:border-t-0"
              >
                <Row
                  lead={
                    <Face
                      name={choice.label}
                      shape="thing"
                      size="medium"
                      symbol={choice.name === null ? "home" : "folder"}
                    />
                  }
                  title={choice.label}
                  meta={meta(choice)}
                  onOpen={() => pick(choice)}
                />
              </div>
            ))}
          </Group>
        )}
      </div>
    </div>
  );
}
