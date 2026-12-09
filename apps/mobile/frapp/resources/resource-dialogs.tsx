import { useState } from "react";
import {
  RESOURCES_WORDS,
  renamedFolderName,
  useCreateDocumentFolder,
  useDeleteDocument,
  useDeleteDocumentFolder,
  useUpdateDocument,
  useUpdateDocumentFolder,
  type ResourceDocumentRow,
  type ResourcesPlace,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { toast, toastLine } from "../ui/toast";

/** What a dialog acts on: a file, or a folder's place. */
export type ResourceTarget =
  | { type: "file"; doc: ResourceDocumentRow }
  | { type: "folder"; place: ResourcesPlace };

function targetName(target: ResourceTarget): string {
  return target.type === "file" ? target.doc.title : target.place.label;
}

/** Rename (R4Menus): web's `resources/resource-dialogs.tsx`, one field. */
export function RenameResourceDialog({
  target,
  onClose,
}: {
  target: ResourceTarget | null;
  onClose: () => void;
}) {
  if (!target) return null;
  return (
    <RenameForm
      key={target.type === "file" ? target.doc.id : target.place.key}
      target={target}
      onClose={onClose}
    />
  );
}

function RenameForm({
  target,
  onClose,
}: {
  target: ResourceTarget;
  onClose: () => void;
}) {
  const [name, setName] = useState(targetName(target));
  const [error, setError] = useState<string | null>(null);
  const renameFile = useUpdateDocument();
  const renameFolder = useUpdateDocumentFolder();
  const pending = renameFile.isPending || renameFolder.isPending;
  const trimmed = name.trim();

  const save = () => {
    if (!trimmed || trimmed === targetName(target).trim()) {
      onClose();
      return;
    }
    const done = {
      onSuccess: () => {
        toast({ line: RESOURCES_WORDS.renamed });
        onClose();
      },
      onError: (failure: unknown) => setError(errorCopy(failure)),
    };
    if (target.type === "file") {
      renameFile.mutate({ id: target.doc.id, title: trimmed }, done);
    } else if (target.place.folder) {
      renameFolder.mutate(
        {
          id: target.place.folder.id,
          name: renamedFolderName(target.place, trimmed),
        },
        done,
      );
    }
  };

  return (
    <Dialog
      open
      title={
        target.type === "folder"
          ? RESOURCES_WORDS.renameFolder
          : RESOURCES_WORDS.renameFile
      }
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={RESOURCES_WORDS.save}
            pending={pending}
            unmet={trimmed ? null : RESOURCES_WORDS.name}
            onPress={save}
          />
        </>
      }
    >
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          selectTextOnFocus
          value={name}
          onChangeText={(next) => {
            setName(next);
            setError(null);
          }}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}

/** Delete asks first (R4Menus): web's `DeleteResourceDialog`. */
export function DeleteResourceDialog({
  target,
  onClose,
  onDeletedPlace,
}: {
  target: ResourceTarget | null;
  onClose: () => void;
  onDeletedPlace: (place: ResourcesPlace) => void;
}) {
  const deleteFile = useDeleteDocument();
  const deleteFolder = useDeleteDocumentFolder();
  const pending = deleteFile.isPending || deleteFolder.isPending;

  const confirm = () => {
    if (!target) return;
    const failed = (failure: unknown) =>
      toast({ line: toastLine(RESOURCES_WORDS.cantDelete, errorCopy(failure)) });
    if (target.type === "file") {
      deleteFile.mutate(target.doc.id, {
        onSuccess: () => {
          toast({ line: RESOURCES_WORDS.deleted });
          onClose();
        },
        onError: failed,
      });
    } else if (target.place.folder) {
      const place = target.place;
      deleteFolder.mutate(target.place.folder.id, {
        onSuccess: () => {
          toast({ line: RESOURCES_WORDS.deleted });
          onClose();
          onDeletedPlace(place);
        },
        onError: failed,
      });
    }
  };

  return (
    <Dialog
      open={target !== null}
      title={
        target
          ? target.type === "file"
            ? RESOURCES_WORDS.deleteFile(target.doc.title)
            : RESOURCES_WORDS.deleteFolder(target.place.label)
          : ""
      }
      line={
        target?.type === "folder"
          ? RESOURCES_WORDS.deleteFolderLine
          : RESOURCES_WORDS.deleteFileLine
      }
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="danger"
            size="base"
            label={RESOURCES_WORDS.delete}
            pending={pending}
            onPress={confirm}
          />
        </>
      }
    />
  );
}

/** Where a new folder goes: the top (`null`), or inside a place's folder. */
export type NewFolderTarget = { inside: ResourcesPlace | null };

/**
 * New folder (3C6, #7298): web's `NewFolderDialog`, one name, at the top or
 * inside a folder (`inside_folder_id`). A refusal shows in the API's words.
 */
export function NewFolderDialog({
  target,
  onClose,
}: {
  target: NewFolderTarget | null;
  onClose: () => void;
}) {
  if (!target) return null;
  return (
    <NewFolderForm
      key={target.inside?.key ?? "top"}
      target={target}
      onClose={onClose}
    />
  );
}

function NewFolderForm({
  target,
  onClose,
}: {
  target: NewFolderTarget;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useCreateDocumentFolder();
  const trimmed = name.trim();

  const save = () => {
    if (!trimmed || create.isPending) return;
    const inside = target.inside?.folder ?? null;
    create.mutate(
      inside ? { name: trimmed, inside_folder_id: inside.id } : { name: trimmed },
      {
        onSuccess: () => {
          toast({ line: RESOURCES_WORDS.folderMade });
          onClose();
        },
        onError: (failure: unknown) => setError(errorCopy(failure, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <Dialog
      open
      title={
        target.inside
          ? RESOURCES_WORDS.newFolderIn(target.inside.label)
          : RESOURCES_WORDS.newFolder
      }
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={RESOURCES_WORDS.newFolder}
            pending={create.isPending}
            unmet={trimmed ? null : RESOURCES_WORDS.name}
            onPress={save}
          />
        </>
      }
    >
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          value={name}
          onChangeText={(next) => {
            setName(next);
            setError(null);
          }}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}
