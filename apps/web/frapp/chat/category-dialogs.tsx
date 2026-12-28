"use client";

import {
  CHAPTER_CHANNELS_WORDS as WORDS,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { useCategoryRename } from "@repo/hooks/chapter-channels-model";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";

/**
 * A category's rename and delete questions, shared by Settings › Chat ›
 * Channels and a category heading's menu in the chat rail (#7899), so the
 * two can't drift. The actions are `useCategoryActions`' in `@repo/hooks`.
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
      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => (open ? undefined : onCloseRename())}
        title={WORDS.renameTitle}
      >
        {renaming ? (
          <RenameForm
            category={renaming}
            onRename={onRename}
            onClose={onCloseRename}
          />
        ) : null}
      </Dialog>
      <Dialog
        track="category-dialogs: delete title"
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : onCloseDelete())}
        title={WORDS.deleteTitle(deleting?.name ?? "")}
        line={WORDS.deleteLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={onCloseDelete}
            />
            <Button
              label={WORDS.deleteConfirm}
              variant="danger"
              onClick={onConfirmDelete}
            />
          </>
        }
      />
    </>
  );
}

function RenameForm({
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
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Field label={WORDS.nameField} error={problem}>
        <TextField
          size="base"
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button
          label={CONTROL_WORDS.cancel}
          variant="quiet"
          onClick={onClose}
        />
        <Button
          label={WORDS.save}
          type="submit"
          variant="main"
          unmet={unmet}
          pending={sending}
        />
      </div>
    </form>
  );
}
