import { useState } from "react";
import {
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  type RushStageCategory,
} from "@repo/validation";
import { RECRUITMENT_WORDS as WORDS } from "./recruitment-settings";
import type { StageDraft } from "./rush-stage-drafts";
import type { RushTag } from "./use-rush-pipeline";

/**
 * Settings › Chapter › Recruitment's Stages and Tags editors (3F9, #7451),
 * one model for web's views (`apps/web/frapp/settings/recruitment-lists.tsx`)
 * and the phone's screens (`apps/mobile/frapp/settings/recruitment-lists.tsx`).
 * The stage edits work on the whole draft list, since every change sends the
 * whole list (`useRecruitmentStages`); each app draws its own rows and
 * passes its own icons.
 */

/** A client key for a stage added here and not yet saved. */
let added = 0;

/** The edits a Stages list makes, each handing the whole new list to `change`. */
export function stageListEdits(
  drafts: readonly StageDraft[],
  change: (next: StageDraft[]) => void,
) {
  return {
    /** The stages in one category, in their order. */
    inCategory: (key: RushStageCategory) =>
      drafts.filter((draft) => draft.category === key),
    /** Changes one stage: its name, or whether the board shows it. */
    replace: (rowKey: string, patch: Partial<StageDraft>) =>
      change(
        drafts.map((draft) =>
          draft.rowKey === rowKey ? { ...draft, ...patch } : draft,
        ),
      ),
    /** Drags a stage within its category; the others keep their places. */
    move: (key: RushStageCategory, from: number, to: number) => {
      const moved = drafts.filter((draft) => draft.category === key);
      const [row] = moved.splice(from, 1);
      if (!row) return;
      moved.splice(to, 0, row);
      change([...drafts.filter((draft) => draft.category !== key), ...moved]);
    },
    /** Adds a stage at the foot of a category; false when nothing was typed. */
    add: (key: RushStageCategory, typed: string): boolean => {
      const name = typed.trim();
      if (!name) return false;
      change([
        ...drafts,
        {
          rowKey: `new-${(added += 1)}`,
          label: name,
          category: key,
          hidden: false,
        },
      ]);
      return true;
    },
  };
}

/** A stage's row, with the Rename entry when the viewer can change it. */
export function stageRow<Icon>(
  draft: StageDraft,
  {
    manage,
    renameIcon,
    onRename,
  }: { manage: boolean; renameIcon: Icon; onRename: () => void },
) {
  return {
    key: draft.rowKey,
    label: draft.label,
    title: draft.label,
    meta: draft.hidden ? WORDS.stages.hidden : undefined,
    quiet: draft.hidden,
    menu: manage
      ? [{ label: WORDS.rename, icon: renameIcon, onSelect: onRename }]
      : undefined,
  };
}

/** A tag's Rename and Delete, held while offline. */
export function tagMenuEntries<Icon>(
  tag: RushTag,
  {
    offline,
    icons,
    onRename,
    onDelete,
  }: {
    offline: boolean;
    icons: { rename: Icon; delete: Icon };
    onRename: (tag: RushTag) => void;
    onDelete: (tag: RushTag) => void;
  },
) {
  return [
    {
      label: WORDS.rename,
      icon: icons.rename,
      disabled: offline,
      onSelect: () => onRename(tag),
    },
    {
      label: WORDS.tags.deleteAction,
      icon: icons.delete,
      danger: true,
      disabled: offline,
      onSelect: () => onDelete(tag),
    },
  ];
}

/**
 * An add line's handler (a tag, a QR code's label): false when nothing was
 * typed, else adds it and clears the line; a refusal is said by `add`.
 */
export function typedAdder(add: (typed: string) => Promise<unknown>) {
  return (typed: string): boolean => {
    if (!typed.trim()) return false;
    void add(typed);
    return true;
  };
}

/** The dialog (web) or sheet (phone) a stage's or a tag's new name is typed in. */
export type NameEditorProps = {
  open: boolean;
  title: string;
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
};

/** The stage being renamed, and its name editor. */
export function useStageRename(
  replace: (rowKey: string, patch: Partial<StageDraft>) => void,
) {
  const [renaming, setRenaming] = useState<StageDraft | null>(null);
  const nameEditor: NameEditorProps = {
    open: renaming !== null,
    title: WORDS.renameStage,
    value: renaming?.label ?? "",
    maxLength: RUSH_STAGE_LABEL_MAX,
    onClose: () => setRenaming(null),
    onSave: (name) => {
      if (renaming) replace(renaming.rowKey, { label: name });
      setRenaming(null);
    },
  };
  return { setRenaming, nameEditor };
}

/**
 * The tag being renamed, with its name editor, and the one being deleted,
 * whose confirm closes once the delete is through.
 */
export function useTagEditing(tags: {
  rename: (tag: RushTag, name: string) => Promise<unknown>;
  remove: (tag: RushTag) => Promise<unknown>;
}) {
  const [renaming, setRenaming] = useState<RushTag | null>(null);
  const [deleting, setDeleting] = useState<RushTag | null>(null);
  const nameEditor: NameEditorProps = {
    open: renaming !== null,
    title: WORDS.renameTag,
    value: renaming?.label ?? "",
    maxLength: RUSH_TAG_LABEL_MAX,
    onClose: () => setRenaming(null),
    onSave: (name) => {
      if (renaming) void tags.rename(renaming, name);
      setRenaming(null);
    },
  };
  return {
    setRenaming,
    nameEditor,
    deleting,
    setDeleting,
    confirmDelete: () => {
      if (!deleting) return;
      void tags.remove(deleting).then(() => setDeleting(null));
    },
  };
}
