import { useState } from "react";
import {
  RUSH_STAGE_CATEGORIES,
  RUSH_STAGE_CATEGORY_LABELS,
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  SORTABLE_WORDS,
  type RushStageCategory,
} from "@repo/validation";
import { RECRUITMENT_WORDS as WORDS } from "./recruitment-settings";
import { rushStageColour } from "./rush-people";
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
  /** Says why a stage dropped past its kind came back. */
  stopped: (line: string) => void,
) {
  return {
    /** Changes one stage: its name, or whether the board shows it. */
    replace: (rowKey: string, patch: Partial<StageDraft>) =>
      change(
        drafts.map((draft) =>
          draft.rowKey === rowKey ? { ...draft, ...patch } : draft,
        ),
      ),
    /**
     * Drags a stage among the ones of its kind: dropped past them, it stops
     * beside the nearest. Answers what to say of where it landed.
     */
    move: (from: number, to: number): string => {
      const rows = inBoardOrder(drafts);
      const [row] = rows.splice(from, 1);
      if (!row) return "";
      const first = rows.findIndex(({ category }) => category === row.category);
      const own = rows.filter(({ category }) => category === row.category);
      const at =
        first < 0 ? from : Math.min(Math.max(to, first), first + own.length);
      rows.splice(at, 0, row);
      if (at !== from) change(rows);
      if (at !== to) {
        stopped(WORDS.stages.among(RUSH_STAGE_CATEGORY_LABELS[row.category]));
      }
      return SORTABLE_WORDS.movedTo(row.label, at + 1, rows.length);
    },
    /** Adds a stage after the ones of a kind. */
    add: (category: RushStageCategory, typed: string) =>
      change([
        ...drafts,
        {
          rowKey: `new-${(added += 1)}`,
          label: typed.trim(),
          category,
          hidden: false,
        },
      ]),
  };
}

/** The stages as the board has them: by kind, then in the chapter's order. */
const inBoardOrder = (drafts: readonly StageDraft[]) =>
  RUSH_STAGE_CATEGORIES.flatMap((key) =>
    drafts.filter((draft) => draft.category === key),
  );

/**
 * The stages' rows, in the board's order. A stage moves among the ones of its
 * kind, so one that is alone in its kind has no grip. One that goes by a
 * name of its own says its kind under it: a stage never changes kind, and
 * the list's refusals name one.
 *
 * Its Rename is a button beside its Show switch, drawn by each app, not a
 * one-item menu (#7900).
 */
export function stageRows(drafts: readonly StageDraft[]) {
  const rows = inBoardOrder(drafts);
  return rows.map((draft, at) => {
    const up = rows[at - 1]?.category === draft.category;
    const down = rows[at + 1]?.category === draft.category;
    return {
      draft,
      colour: rushStageColour(draft.category),
      row: {
        key: draft.rowKey,
        label: draft.label,
        title: draft.label,
        strong: true,
        meta:
          [stageKind(draft), draft.hidden ? WORDS.stages.hidden : null]
            .filter(Boolean)
            .join(" · ") || undefined,
        quiet: draft.hidden,
        fixed: !up && !down,
        steps: { up, down },
      },
    };
  });
}

/** A stage's kind, where its own name isn't already it. */
const stageKind = ({ label, category }: StageDraft): string | undefined => {
  const kind = RUSH_STAGE_CATEGORY_LABELS[category];
  return label.trim().toLowerCase() === kind.toLowerCase() ? undefined : kind;
};

/** The stage a new one can go after: the last of each kind, and its kind. */
export function stagePlaces(drafts: readonly StageDraft[]) {
  return RUSH_STAGE_CATEGORIES.map((value) => {
    const last = drafts.filter(({ category }) => category === value).at(-1);
    return {
      value,
      label: last?.label ?? RUSH_STAGE_CATEGORY_LABELS[value],
      detail: last && stageKind(last),
    };
  });
}

/** Where a new stage starts: with the ones the chapter has met. */
export const NEW_STAGE_AFTER: RushStageCategory = "met";

/** A stage's Rename button's words: "Rename Contacted". */
export const renameStageLabel = (label: string) => `${WORDS.rename} ${label}`;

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
