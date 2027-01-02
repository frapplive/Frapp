import { router } from "expo-router";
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
import { asRoute } from "@/lib/href";
import { useSignInMethodLinking } from "@/lib/settings/sign-in-link";
import { resourceAccessPath } from "../shell/places";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { toastLine } from "@repo/validation";
import { errorToast, tellAs } from "@repo/ui/phone/toast";

/** Resources' toasts on the phone, for the shared dialogs and menu. */
export const RESOURCE_TOASTS: ResourceToasts = {
  say: tellAs("resource-dialogs: line"),
  sayFailed: (title, reason) =>
    errorToast({
      line: toastLine(title, reason),
      track: "resource-dialogs: toast line",
    }),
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

  return (
    <Dialog
      track="resource-dialogs: rename resource title"
      open
      title={renameResourceTitle(target)}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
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
      track="resource-dialogs: words title"
      open={target !== null}
      title={words.title}
      line={words.line}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="danger"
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
  const { name, setName, error, failure, trimmed, pending, save } =
    useNewFolder({
      target,
      onClose,
      // A top-level folder made by someone who manages it opens its
      // Permissions straight away (#7891), as the folder menu's row opens
      // it: a folder starts closed to the chapter's Actives and the maker's
      // tier and above (#7889), and this is where its maker says otherwise.
      // One made inside another starts with that one's lists, so opens
      // nothing.
      onMade: (_name, made, openAccess) => {
        if (openAccess) router.push(asRoute(resourceAccessPath(made.id)));
      },
      create: useCreateDocumentFolder(),
      toasts: RESOURCE_TOASTS,
    });
  useFailureToast(failure, {
    track: "resource-dialogs: new folder failed",
    retry: save,
  });

  return (
    <Dialog
      track="resource-dialogs: new folder title"
      open
      title={newFolderTitle(target)}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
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

/** Asks for a Google account before Drive: web's `LinkGoogleDialog`. */
export function LinkGoogleDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return open ? <LinkGoogle onClose={onClose} /> : null;
}

function LinkGoogle({ onClose }: { onClose: () => void }) {
  const { link, busy } = useSignInMethodLinking();
  return (
    <Dialog
      track="resource-dialogs: link google"
      open
      title={RESOURCES_WORDS.linkGoogleFirst}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={RESOURCES_WORDS.notNow}
            onPress={onClose}
          />
          <Button
            variant="main"
            label={RESOURCES_WORDS.linkGoogle}
            pending={busy !== null}
            onPress={() => void link("google").then(onClose)}
          />
        </>
      }
    />
  );
}
