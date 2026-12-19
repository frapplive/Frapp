import {
  CHAPTER_CHANNELS_WORDS as WORDS,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { useCategoryRename } from "@repo/hooks/chapter-channels-model";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";

/**
 * A category's rename and delete questions, shared by Settings › Chat ›
 * Channels and a category heading's long press on the Chat tab (#7899), so
 * the two can't drift; web's twin is `apps/web/frapp/chat/category-dialogs.tsx`.
 * The actions are `useCategoryActions`' in `@repo/hooks`, and which category
 * is being renamed or deleted is `useCategoryEditing`'s.
 */
export function CategoryDialogs({
  renaming,
  deleting,
  onRename,
  onCloseRename,
  onCloseDelete,
  onConfirmDelete,
}: {
  renaming: ChapterCategoryRow | null;
  deleting: ChapterCategoryRow | null;
  onRename: (id: string, name: string) => Promise<boolean>;
  onCloseRename: () => void;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
}) {
  return (
    <>
      {renaming ? (
        <RenameDialog
          category={renaming}
          onRename={onRename}
          onClose={onCloseRename}
        />
      ) : null}
      <Dialog
        track="category-dialogs: delete title"
        open={deleting !== null}
        title={WORDS.deleteTitle(deleting?.name ?? "")}
        line={WORDS.deleteLine}
        onClose={onCloseDelete}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={onCloseDelete}
            />
            <Button
              variant="danger"
              size="base"
              label={WORDS.deleteConfirm}
              onPress={onConfirmDelete}
            />
          </>
        }
      />
    </>
  );
}

/** Mounted only while open, so each opening starts on the name it has now. */
function RenameDialog({
  category,
  onRename,
  onClose,
}: {
  category: ChapterCategoryRow;
  onRename: (id: string, name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { draft, setDraft, sending, unmet, problem, save } = useCategoryRename(
    category,
    onRename,
    onClose,
  );
  return (
    <Dialog
      open
      title={WORDS.renameTitle}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={WORDS.save}
            pending={sending}
            unmet={unmet}
            onPress={save}
          />
        </>
      }
    >
      <Field label={WORDS.nameField} error={problem}>
        <TextField
          size="base"
          autoFocus
          selectTextOnFocus
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}
