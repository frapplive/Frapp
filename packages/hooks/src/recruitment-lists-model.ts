import { useState } from "react";
import {
  OFFLINE_WORD,
  RUSH_STAGE_CATEGORIES,
  RUSH_STAGE_CATEGORY_LABELS,
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  SORTABLE_WORDS,
  type RushStageCategory,
} from "@repo/validation";
import { useScreenRead } from "./first-try";
import {
  RECRUITMENT_WORDS as WORDS,
  useRecruitmentStages,
  useRecruitmentTags,
} from "./recruitment-settings";
import { rushStageColour } from "./rush-people";
import type { StageDraft } from "./rush-stage-drafts";
import type { Tell } from "./use-failure-line";
import type { RushTag } from "./use-rush-pipeline";

/**
 * Settings › Chapter › Recruitment's Stages and Tags editors (3F9, #7451),
 * one model for web's views (`apps/web/frapp/settings/recruitment-lists.tsx`)
 * and the phone's screens (`apps/mobile/frapp/settings/recruitment-lists.tsx`).
 * The stage edits work on the whole draft list, since every change sends the
 * whole list (`useRecruitmentStages`); each app only draws.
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
const NEW_STAGE_AFTER: RushStageCategory = "met";

/** The dialog (web) or sheet (phone) a stage's or a tag's new name is typed in. */
export type NameEditorProps = {
  open: boolean;
  title: string;
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
};

/** A stage's or a tag's name as it is typed. Mounted once per opening. */
export function useNameForm({
  value,
  onSave,
}: Pick<NameEditorProps, "value" | "onSave">) {
  const [name, setName] = useState(value);
  const trimmed = name.trim();
  return {
    name,
    setName,
    /** Closing would lose something. */
    changed: name !== value,
    /** Why it can't be saved yet. */
    unmet: trimmed ? null : WORDS.nameMissing,
    save: () => {
      if (trimmed) onSave(trimmed);
    },
  };
}

/** A new stage: its name, and the one it goes after. Mounted once per opening. */
export function useNewStageForm({
  onAdd,
  onClose,
}: {
  onAdd: (category: RushStageCategory, name: string) => void;
  onClose: () => void;
}) {
  const [after, setAfter] = useState(NEW_STAGE_AFTER);
  return {
    after,
    setAfter,
    onSave: (name: string) => {
      onAdd(after, name);
      onClose();
    },
  };
}

/** The Stages list: its rows, what each can do, and the form for a new one. */
export function useStagesList({
  tell,
  isOffline,
}: {
  tell: Tell;
  isOffline: boolean;
}) {
  const { access, pipeline, drafts, problem, change } = useRecruitmentStages({
    tell,
  });
  const { replace, move, add } = stageListEdits(drafts, change, tell);
  const [renaming, setRenaming] = useState<StageDraft | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = stageRows(drafts);
  const editable = access.manage && !isOffline;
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
  return {
    ...useScreenRead(pipeline, WORDS.stages.loadFailed),
    /** This role changes the stages; any other reads them. */
    canManage: access.manage,
    /** They can be changed now: not while offline. */
    editable,
    movable: editable && rows.some(({ row }) => !row.fixed),
    move,
    rows: rows.map(({ draft, colour, row }) => ({
      colour,
      row,
      rename: {
        label: `${WORDS.rename} ${draft.label}`,
        open: () => setRenaming(draft),
      },
      /** Whether the board shows it. */
      shown: {
        label: WORDS.stages.show(draft.label),
        checked: !draft.hidden,
        change: (shown: boolean) => replace(draft.rowKey, { hidden: !shown }),
      },
    })),
    /** Why the last change wasn't saved. */
    problem,
    nameEditor,
    newStage: {
      open: adding,
      setOpen: setAdding,
      unmet: isOffline ? OFFLINE_WORD : null,
      places: stagePlaces(drafts),
      add,
    },
  };
}

/** The Tags list: by name, with add, rename and delete. */
export function useTagsList({
  tell,
  isOffline,
}: {
  tell: Tell;
  isOffline: boolean;
}) {
  const { access, pipeline, tags, full, add, rename, remove } =
    useRecruitmentTags({ tell });
  const [renaming, setRenaming] = useState<RushTag | null>(null);
  const [deleting, setDeleting] = useState<RushTag | null>(null);
  const [removing, setRemoving] = useState(false);
  // The empty list's button puts the line to type the first tag in its place.
  const [adding, setAdding] = useState(false);
  const canManage = access.manage;
  const unmet = isOffline ? OFFLINE_WORD : null;
  const none = tags.length === 0 && !adding;
  const nameEditor: NameEditorProps = {
    open: renaming !== null,
    title: WORDS.renameTag,
    value: renaming?.label ?? "",
    maxLength: RUSH_TAG_LABEL_MAX,
    onClose: () => setRenaming(null),
    onSave: (name) => {
      if (renaming) void rename(renaming, name);
      setRenaming(null);
    },
  };
  return {
    ...useScreenRead(pipeline, WORDS.tags.loadFailed),
    /** This role changes the tags; any other reads them. */
    canManage,
    tags,
    /** What a tag's "..." or long press offers, held while offline. */
    menuOf: (tag: RushTag) => [
      {
        label: WORDS.rename,
        icon: "edit" as const,
        disabled: isOffline,
        onSelect: () => setRenaming(tag),
      },
      {
        label: WORDS.tags.deleteAction,
        icon: "delete" as const,
        danger: true,
        disabled: isOffline,
        onSelect: () => setDeleting(tag),
      },
    ],
    /** No tags yet: the empty place, with its button for who can add one. */
    empty: none
      ? { onAdd: canManage ? () => setAdding(true) : undefined, unmet }
      : null,
    /** The line a tag is typed in, or `null` where there is none to add. */
    addLine:
      canManage && !full && !none
        ? { autoFocus: adding, disabled: isOffline, onAdd: add }
        : null,
    /** The chapter has all the tags it can. */
    full: canManage && full,
    nameEditor,
    /** Delete's question, which stays up until the delete is through. */
    deletion: {
      open: deleting !== null,
      words: {
        title: deleting ? WORDS.tags.deleteTitle(deleting.label) : "",
        body: WORDS.tags.deleteBody,
        action: WORDS.tags.deleteAction,
      },
      unmet,
      pending: removing,
      cancel: () => setDeleting(null),
      confirm: () => {
        if (!deleting || removing) return;
        setRemoving(true);
        void remove(deleting).then((gone) => {
          setRemoving(false);
          if (gone) setDeleting(null);
        });
      },
    },
  };
}
