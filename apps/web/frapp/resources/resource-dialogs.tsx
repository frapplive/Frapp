"use client";

import { toastLine } from "@repo/validation";
import type { FormEvent } from "react";
import {
  RESOURCES_WORDS,
  useCreateDocumentFolder,
  useDeleteDocument,
  useDeleteDocumentFolder,
  useUpdateDocument,
  useUpdateDocumentFolder,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourcesPlace,
} from "@repo/hooks";
import {
  deleteResourceWords,
  newFolderTitle,
  renameResourceTitle,
  resourceTargetKey,
  useDeleteResource,
  useNewFolder,
  useRenameResource,
  type NewFolderTarget,
  type ResourceTarget,
  type ResourceToasts,
} from "@repo/hooks/use-resource-dialogs";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import { useLinkSignIn } from "../settings/use-link-sign-in";

/** Resources' toasts on web, for the shared dialogs and menu. */
export const RESOURCE_TOASTS: ResourceToasts = {
  say: tellAs("resource-dialogs: line"),
  sayFailed: (title, reason) =>
    errorToast({
      line: toastLine(title, reason),
      track: "resource-dialogs: toast line",
    }),
};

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
      track="resource-dialogs: rename resource title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={renameResourceTitle(target)}
    >
      {/* Keyed, so each opening starts from the thing's own name. */}
      {target ? (
        <RenameForm
          key={resourceTargetKey(target)}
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
  const { name, setName, error, failure, trimmed, pending, save } =
    useRenameResource({
      target,
      onClose,
      renameFile: useUpdateDocument(),
      renameFolder: useUpdateDocumentFolder(),
      toasts: RESOURCE_TOASTS,
    });
  useFailureToast(failure, {
    track: "resource-dialogs: rename failed",
    retry: save,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save();
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button label={RESOURCES_WORDS.cancel} size="small" onClick={onClose} />
        <Button
          label={RESOURCES_WORDS.save}
          size="small"
          variant="main"
          type="submit"
          pending={pending}
          unmet={trimmed ? null : RESOURCES_WORDS.name}
        />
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
  const { pending, confirm } = useDeleteResource({
    target,
    onClose,
    onDeletedPlace,
    onDeletedFile,
    deleteFile: useDeleteDocument(),
    deleteFolder: useDeleteDocumentFolder(),
    toasts: RESOURCE_TOASTS,
  });
  const words = deleteResourceWords(target);

  return (
    <Dialog
      track="resource-dialogs: words title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={words.title}
      line={words.line}
      actions={
        <>
          <Button
            label={RESOURCES_WORDS.cancel}
            size="small"
            onClick={onClose}
          />
          <Button
            label={RESOURCES_WORDS.delete}
            size="small"
            variant="danger"
            pending={pending}
            onClick={confirm}
          />
        </>
      }
    />
  );
}

/**
 * New folder (3C6, #7298): one name, at the top or inside a folder
 * (`inside_folder_id`), where it is named under it and starts with its
 * lists. Inside a folder from Google Drive the menu never offers it; the
 * API's 409 shows here in its words if it comes.
 *
 * A folder starts closed (#7889), so a top-level one made by someone who
 * manages it goes straight to its Permissions (#7891), where the
 * rows say who it lets in; an inner one starts with its parent's lists and
 * just opens.
 */
export function NewFolderDialog({
  target,
  onClose,
  onMade,
}: {
  target: NewFolderTarget | null;
  onClose: () => void;
  /**
   * The folder as the API made it; `openAccess` when its lists are to be
   * set now (a top-level folder the maker manages).
   */
  onMade?: (folder: ResourceFolderRow, openAccess: boolean) => void;
}) {
  return (
    <Dialog
      track="resource-dialogs: new folder title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={newFolderTitle(target)}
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
  onMade?: (folder: ResourceFolderRow, openAccess: boolean) => void;
}) {
  const create = useCreateDocumentFolder();
  const { name, setName, error, failure, trimmed, pending, save } =
    useNewFolder({
      target,
      onClose,
      onMade: (_name, folder, openAccess) => onMade?.(folder, openAccess),
      create,
      toasts: RESOURCE_TOASTS,
    });
  useFailureToast(failure, {
    track: "resource-dialogs: new folder failed",
    retry: save,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save();
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
      <Field label={RESOURCES_WORDS.name} error={error}>
        <TextField
          size="base"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button label={RESOURCES_WORDS.cancel} size="small" onClick={onClose} />
        <Button
          label={RESOURCES_WORDS.newFolder}
          size="small"
          variant="main"
          type="submit"
          pending={pending}
          unmet={trimmed ? null : RESOURCES_WORDS.name}
        />
      </div>
    </form>
  );
}

/**
 * Open in Google Drive, pressed by a member with no Google account linked
 * (R4Link): Drive has nobody to let in until one is.
 */
export function LinkGoogleDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { link, linking, unmet } = useLinkSignIn();
  return (
    <Dialog
      track="resource-dialogs: link google"
      open={open}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={RESOURCES_WORDS.linkGoogleFirst}
      actions={
        <>
          <Button
            label={RESOURCES_WORDS.notNow}
            size="small"
            onClick={onClose}
          />
          <Button
            label={RESOURCES_WORDS.linkGoogle}
            size="small"
            variant="main"
            pending={linking !== null}
            unmet={unmet}
            onClick={() => void link("google")}
          />
        </>
      }
    />
  );
}
