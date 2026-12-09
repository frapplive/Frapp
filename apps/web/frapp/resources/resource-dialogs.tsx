"use client";

import { useState, type FormEvent } from "react";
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
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { toast } from "../ui/toast";

/** What a dialog acts on: a file, or a folder's place. */
export type ResourceTarget =
  | { type: "file"; doc: ResourceDocumentRow }
  | { type: "folder"; place: ResourcesPlace };

function targetName(target: ResourceTarget): string {
  return target.type === "file" ? target.doc.title : target.place.label;
}

/**
 * Rename (R4Menus): one field in a short dialog, drawn from the kit's
 * `Dialog` and `Field` as Google Drive, Dropbox and Notion each ask it. A
 * folder is renamed by its own name; the path above it stays.
 */
export function RenameResourceDialog({
  target,
  onClose,
}: {
  target: ResourceTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        target?.type === "folder"
          ? RESOURCES_WORDS.renameFolder
          : RESOURCES_WORDS.renameFile
      }
    >
      {/* Keyed, so each opening starts from the thing's own name. */}
      {target ? (
        <RenameForm
          key={target.type === "file" ? target.doc.id : target.place.key}
          target={target}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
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
  const unchanged = trimmed === targetName(target).trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || unchanged) {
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
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onFocus={(event) => event.target.select()}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          type="submit"
          pending={pending}
          unmet={trimmed ? null : RESOURCES_WORDS.name}
        >
          {RESOURCES_WORDS.save}
        </Button>
      </div>
    </form>
  );
}

/**
 * Delete asks first (R4Menus: the red row, last, "confirmed by a dialog").
 * A file is gone for everyone; a folder's files move to the top
 * (`chapter-docs.md` § Folders).
 */
export function DeleteResourceDialog({
  target,
  onClose,
  onDeletedPlace,
  onDeletedFile,
}: {
  target: ResourceTarget | null;
  onClose: () => void;
  /** A folder went: the page steps out of it if it stood there. */
  onDeletedPlace: (place: ResourcesPlace) => void;
  /** A file went: the viewer steps back to its folder if it had it open. */
  onDeletedFile?: (doc: ResourceDocumentRow) => void;
}) {
  const deleteFile = useDeleteDocument();
  const deleteFolder = useDeleteDocumentFolder();
  const pending = deleteFile.isPending || deleteFolder.isPending;

  const confirm = () => {
    if (!target) return;
    const failed = (failure: unknown) =>
      toast({ line: toastLine(RESOURCES_WORDS.cantDelete, errorCopy(failure)) });
    if (target.type === "file") {
      const doc = target.doc;
      deleteFile.mutate(doc.id, {
        onSuccess: () => {
          toast({ line: RESOURCES_WORDS.deleted });
          onClose();
          onDeletedFile?.(doc);
        },
        onError: failed,
      });
    } else if (target.place.folder) {
      const place = target.place;
      deleteFolder.mutate(place.folder!.id, {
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
      onOpenChange={(open) => (open ? undefined : onClose())}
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
      actions={
        <>
          <Button size="small" onClick={onClose}>
            {RESOURCES_WORDS.cancel}
          </Button>
          <Button
            size="small"
            variant="danger"
            pending={pending}
            onClick={confirm}
          >
            {RESOURCES_WORDS.delete}
          </Button>
        </>
      }
    />
  );
}

/** Where a new folder goes: the top (`null`), or inside a place's folder. */
export type NewFolderTarget = { inside: ResourcesPlace | null };

/**
 * New folder (3C6, #7298): one name, at the top or inside a folder
 * (`inside_folder_id`), where it is named under it and starts with its
 * lists. Inside a folder from Google Drive the menu never offers it; the
 * API's 409 shows here in its words if it comes.
 */
export function NewFolderDialog({
  target,
  onClose,
  onMade,
}: {
  target: NewFolderTarget | null;
  onClose: () => void;
  /** The folder's full name, to open it. */
  onMade?: (name: string) => void;
}) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        target?.inside
          ? RESOURCES_WORDS.newFolderIn(target.inside.label)
          : RESOURCES_WORDS.newFolder
      }
    >
      {target ? (
        <NewFolderForm
          key={target.inside?.key ?? "top"}
          target={target}
          onClose={onClose}
          onMade={onMade}
        />
      ) : null}
    </Dialog>
  );
}

function NewFolderForm({
  target,
  onClose,
  onMade,
}: {
  target: NewFolderTarget;
  onClose: () => void;
  onMade?: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useCreateDocumentFolder();
  const trimmed = name.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || create.isPending) return;
    const inside = target.inside?.folder ?? null;
    create.mutate(
      inside ? { name: trimmed, inside_folder_id: inside.id } : { name: trimmed },
      {
        onSuccess: (made) => {
          toast({ line: RESOURCES_WORDS.folderMade });
          onClose();
          onMade?.(made.name);
        },
        onError: (failure: unknown) => setError(errorCopy(failure, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          type="submit"
          pending={create.isPending}
          unmet={trimmed ? null : RESOURCES_WORDS.name}
        >
          {RESOURCES_WORDS.newFolder}
        </Button>
      </div>
    </form>
  );
}
