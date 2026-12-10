import { useMemo, useState } from "react";
import {
  CLASS_MENTION_COPY,
  PLEDGE_CLASS_ASSIGNMENTS_MAX,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  deletePledgeClassConfirm,
  memberCountLabel,
} from "@repo/validation";
import { MEMBERS_PAGE_WORDS as WORDS, movedList } from "./members-settings";
import {
  addRow,
  addableClassMembers,
  classAssignments,
  classMemberCounts,
  classRowsOf,
  movesFromLabel,
  renumberRows,
  type ClassEditorRow,
  type ClassMember,
} from "./pledge-class-editor";
import type { Mutation, SavedOrSaid, Say } from "./screen-model-deps";
import { useConfirmAsking } from "./use-confirm-asking";
import { pledgeClassGroup } from "./use-groups";
import type { PledgeClass, PledgeClassAssignment } from "./use-pledge-classes";

/*
 * Members and invites › Pledge class (3F6, #7448): the rules both apps'
 * views draw, web's `apps/web/frapp/settings/members-classes.tsx` and the
 * phone's `apps/mobile/frapp/settings/members-classes.tsx`. Each app hands
 * in its own mutations, its offline refusal (`useRefuseOffline`, which says
 * so in its toast) and its toast, and keeps only the drawing.
 */

/**
 * The line under the class list: how to start for a chapter with none, how
 * dragging works once there are two, else nothing (and nothing while the
 * classes load).
 */
export function pledgeClassListFootnote(
  classes: readonly PledgeClass[] | undefined,
): string | null {
  if (classes !== undefined && classes.length === 0) {
    return PLEDGE_CLASS_SETTINGS_COPY.empty;
  }
  return (classes?.length ?? 0) > 1
    ? PLEDGE_CLASS_SETTINGS_COPY.footnote
    : null;
}

/** The class list: each class's member count, and adding one by name. */
export function usePledgeClassList({
  classes,
  members,
  create,
  refuseOffline,
  say,
}: {
  classes: readonly PledgeClass[];
  members: readonly ClassMember[] | undefined;
  create: Mutation<string>;
  refuseOffline: () => boolean;
  say: Say;
}) {
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  return {
    /** At the cap: the add line is off and a footnote says why. */
    full: classes.length >= PLEDGE_CLASSES_MAX,
    /** A class's member count, once the roster is read. */
    countLabel: (id: string) =>
      members ? memberCountLabel(counts.get(id) ?? 0) : undefined,
    /** The add line's submit: false keeps what was typed. */
    add: (typed: string) => {
      const name = typed.trim();
      if (!name || refuseOffline()) return false;
      create.mutateAsync(name).catch(() => say(WORDS.addFailed(name)));
      return true;
    },
  };
}

/**
 * Delete, confirmed with how many members it leaves without one.
 * `keepWhileClosing` is `useConfirmAsking`'s.
 */
export function usePledgeClassRemoval({
  members,
  del,
  refuseOffline,
  say,
  onDeleted,
  keepWhileClosing,
}: {
  members: readonly ClassMember[] | undefined;
  del: Mutation<string>;
  refuseOffline: () => boolean;
  say: Say;
  onDeleted: () => void;
  keepWhileClosing: boolean;
}) {
  const { asking, open, ask, close } =
    useConfirmAsking<PledgeClass>(keepWhileClosing);
  const count =
    asking && members ? (classMemberCounts(members).get(asking.id) ?? 0) : null;
  return {
    ask,
    open,
    close,
    words: deletePledgeClassConfirm(asking?.name ?? "", count),
    confirm: () => {
      if (!asking) return;
      const entry = asking;
      close();
      if (refuseOffline()) return;
      del
        .mutateAsync(entry.id)
        .then(onDeleted)
        .catch(() => say(WORDS.deleteFailed(entry.name)));
    },
  };
}

/**
 * One class's name and @mention switch (#6317), the switch only for a class
 * with members (`pledgeClassGroup`). `undefined` while the class is unread.
 */
export function usePledgeClassEditor<
  G extends {
    id: string;
    kind: string;
    member_ids: readonly string[];
    pledge_class_id?: string | null;
    mentionable: boolean;
  },
>({
  pledgeClass,
  groups,
  rename,
  setMentionable,
  isOffline,
  savedOrSaid,
  say,
}: {
  pledgeClass: PledgeClass | undefined;
  groups: readonly G[] | null | undefined;
  rename: Mutation<{ id: string; name: string }>;
  setMentionable: Mutation<{ id: string; mentionable: boolean }>;
  isOffline: boolean;
  savedOrSaid: SavedOrSaid;
  say: Say;
}) {
  const mention = pledgeClass
    ? pledgeClassGroup(groups, pledgeClass.id)
    : undefined;
  return {
    mention,
    mentionPending: setMentionable.isPending,
    saveName: (name: string): Promise<true | string> =>
      !pledgeClass || isOffline
        ? Promise.resolve(WORDS.offline)
        : savedOrSaid(
            () => rename.mutateAsync({ id: pledgeClass.id, name }),
            WORDS.renameFailed(pledgeClass.name),
          ),
    setMention: (on: boolean) => {
      if (!mention) return;
      setMentionable
        .mutateAsync({ id: mention.id, mentionable: on })
        .catch(() => say(CLASS_MENTION_COPY.saveFailed));
    },
  };
}

/**
 * A class's members in order. Dragging one renumbers the class
 * (`renumberRows`); adding one gives them the next number; each change is
 * written at once, whole or not at all, and shown until the write and the
 * re-read answer.
 */
export function usePledgeClassMembers({
  pledgeClass,
  classes,
  members,
  assign,
  refuseOffline,
  say,
}: {
  pledgeClass: PledgeClass;
  classes: readonly PledgeClass[];
  members: readonly ClassMember[];
  assign: Mutation<PledgeClassAssignment[]>;
  refuseOffline: () => boolean;
  say: Say;
}) {
  // The rows as just changed, shown until the write and the re-read answer.
  const [pending, setPending] = useState<ClassEditorRow[] | null>(null);
  const rows = pending ?? classRowsOf(members, pledgeClass.id, classes);
  const classNames = useMemo(
    () => new Map(classes.map((entry) => [entry.id, entry.name])),
    [classes],
  );
  const addable = addableClassMembers(
    members,
    new Set(rows.map((row) => row.memberId)),
    classNames,
  );

  const change = (next: ClassEditorRow[]) => {
    if (refuseOffline()) return;
    // Worked out against the roster as read, so only what changed is sent.
    const assignments = classAssignments(pledgeClass.id, next, members);
    if (!assignments || assignments.length === 0) return;
    if (assignments.length > PLEDGE_CLASS_ASSIGNMENTS_MAX) {
      say(WORDS.tooManyChanges(PLEDGE_CLASS_ASSIGNMENTS_MAX));
      return;
    }
    setPending(next);
    assign
      .mutateAsync(assignments)
      .catch(() => say(WORDS.saveClassFailed(pledgeClass.name)))
      .finally(() => setPending(null));
  };

  return {
    rows,
    addable,
    /** "Add a member"'s choices: who isn't in it, a mover with their class. */
    addOptions: addable.map((entry) => ({
      value: entry.member.id,
      label: entry.name,
      detail: entry.movesFrom ? movesFromLabel(entry.movesFrom) : undefined,
    })),
    add: (memberId: string) => {
      const entry = addable.find((each) => each.member.id === memberId);
      if (entry) change(addRow(rows, { memberId, name: entry.name }));
    },
    move: (from: number, to: number) =>
      change(renumberRows(movedList(rows, from, to))),
    remove: (memberId: string) =>
      change(rows.filter((each) => each.memberId !== memberId)),
  };
}
