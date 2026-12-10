import {
  RESOURCES_WORDS,
  useCreateDocumentFolder,
  useDeleteDocument,
  useDeleteDocumentFolder,
  useUpdateDocument,
  useUpdateDocumentFolder,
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
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { toast, toastLine } from "../ui/toast";

/** Resources' toasts on the phone, for the shared dialogs and menu. */
export const RESOURCE_TOASTS: ResourceToasts = {
  say: (line) => toast({ line }),
  sayFailed: (title, reason) => toast({ line: toastLine(title, reason) }),
};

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
      key={resourceTargetKey(target)}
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
  const { name, setName, error, trimmed, pending, save } = useRenameResource({
    target,
    onClose,
    renameFile: useUpdateDocument(),
    renameFolder: useUpdateDocumentFolder(),
    toasts: RESOURCE_TOASTS,
  });

  return (
    <Dialog
      open
      title={renameResourceTitle(target)}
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
          onChangeText={setName}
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
  const { pending, confirm } = useDeleteResource({
    target,
    onClose,
    onDeletedPlace,
    deleteFile: useDeleteDocument(),
    deleteFolder: useDeleteDocumentFolder(),
    toasts: RESOURCE_TOASTS,
  });
  const words = deleteResourceWords(target);

  return (
    <Dialog
      open={target !== null}
      title={words.title}
      line={words.line}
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
  const { name, setName, error, trimmed, pending, save } = useNewFolder({
    target,
    onClose,
    create: useCreateDocumentFolder(),
    toasts: RESOURCE_TOASTS,
  });

  return (
    <Dialog
      open
      title={newFolderTitle(target)}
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
          value={name}
          onChangeText={setName}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}
