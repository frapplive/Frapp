import { useState } from "react";
import {
  CHAPTER_CHANNELS_WORDS as WORDS,
  categoryNameProblem,
  categoryRenameUnmet,
  type ChapterCategoryRow,
} from "./chapter-channels";

/**
 * The chapter's categories on Settings › Chapter › Chat › Channels (3F7,
 * #7449), one model for web's view (`apps/web/frapp/settings/
 * chapter-channels.tsx`) and the phone's screen (`apps/mobile/frapp/
 * settings/chapter-channels.tsx`). Each app draws its own list, dialogs and
 * icons; the writes are `useCategoryActions`'.
 */

/** The categories' sortable rows, each with Rename and Delete. */
export function categoryRows<Icon>(
  categories: readonly ChapterCategoryRow[],
  {
    offline,
    icons,
    onRename,
    onDelete,
  }: {
    offline: boolean;
    icons: { rename: Icon; delete: Icon };
    onRename: (category: ChapterCategoryRow) => void;
    onDelete: (category: ChapterCategoryRow) => void;
  },
) {
  return categories.map((category) => ({
    key: category.id,
    label: category.name,
    title: category.name,
    menu: [
      {
        label: WORDS.rename,
        icon: icons.rename,
        onSelect: () => onRename(category),
        disabled: offline,
      },
      {
        label: WORDS.delete,
        icon: icons.delete,
        onSelect: () => onDelete(category),
        danger: true,
        disabled: offline,
      },
    ],
  }));
}

/**
 * The category being renamed and the one being deleted, each its own
 * dialog. Deleting closes the confirm before the write goes out.
 */
export function useCategoryEditing(
  remove: (category: ChapterCategoryRow) => Promise<unknown>,
) {
  const [renaming, setRenaming] = useState<ChapterCategoryRow | null>(null);
  const [deleting, setDeleting] = useState<ChapterCategoryRow | null>(null);
  return {
    renaming,
    setRenaming,
    deleting,
    setDeleting,
    confirmDelete: () => {
      const category = deleting;
      setDeleting(null);
      if (category) void remove(category);
    },
  };
}

/**
 * One category's rename: the typed name, what's wrong with it, and Save,
 * which sends once at a time and closes once the rename is taken.
 */
export function useCategoryRename(
  category: ChapterCategoryRow,
  onRename: (id: string, name: string) => Promise<boolean>,
  onClose: () => void,
) {
  const [draft, setDraft] = useState(category.name);
  const [sending, setSending] = useState(false);
  const unmet = categoryRenameUnmet(draft, category.name);
  return {
    draft,
    setDraft,
    sending,
    unmet,
    problem: categoryNameProblem(draft),
    save: () => {
      if (unmet || sending) return;
      setSending(true);
      void onRename(category.id, draft).then((done) => {
        setSending(false);
        if (done) onClose();
      });
    },
  };
}
