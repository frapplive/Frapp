"use client";

import { Folder, Home } from "lucide-react";
import { useState } from "react";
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
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { EmptyLine } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * Move (3C6, #7298): one file, or the files selected in a folder, into
 * another folder or the top. A searchable list of the places the member may
 * put them (Cursor's and Descript's folder pickers on Mobbin), each saying
 * what moving there does to who sees them (`moveAccessNote`) before it is
 * picked. Picking moves: there is no second button (rulebook § 4).
 *
 * A copy from the connected Drive folder is never offered a Move; if the API
 * refuses one anyway, its words show here.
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
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={
        files.length === 1
          ? MOVE_DOCUMENT_TITLE
          : RESOURCES_WORDS.moveMany(files.length)
      }
      line={files.length === 1 ? files[0]!.title : undefined}
      size="wide"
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
    return <EmptyLine>{RESOURCES_WORDS.nowhereToMove}</EmptyLine>;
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
      {error ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {error}
        </p>
      ) : null}
      <div
        aria-label={RESOURCES_WORDS.moveTo}
        role="group"
        className="fr:max-h-picker-list fr:overflow-y-auto"
      >
        {shown.length === 0 ? (
          <EmptyLine>{RESOURCES_WORDS.noFolderMatches}</EmptyLine>
        ) : (
          <Group>
            {shown.map((choice) => {
              const note = moveChoiceNote(files, folders, choice.name);
              return (
                <div
                  key={choice.name ?? "top"}
                  className="fr:border-t fr:border-line fr:first:border-t-0"
                >
                  <Row
                    lead={
                      <Face name={choice.label} shape="thing" size="medium">
                        {choice.name === null ? (
                          <Home aria-hidden="true" />
                        ) : (
                          <Folder aria-hidden="true" />
                        )}
                      </Face>
                    }
                    title={choice.label}
                    meta={[choice.path, note].filter(Boolean).join(" · ") || undefined}
                    onOpen={() => pick(choice)}
                  />
                </div>
              );
            })}
          </Group>
        )}
      </div>
    </div>
  );
}
