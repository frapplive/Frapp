import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { statusOf } from "@repo/api-sdk";
import {
  MEMBERS_PAGE_WORDS,
  classMemberCounts,
  movedList,
  useCreatePledgeClass,
  useDeletePledgeClass,
  useMemberDisplayNames,
  usePledgeClassOrder,
  useRenamePledgeClass,
  type Directory,
  type DirectoryRow,
  type PledgeClass,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  SORTABLE_WORDS,
  TOAST_UNDO_WORD,
  addPledgeClassLabel,
  deletePledgeClassConfirm,
  memberCountLabel,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { TextField } from "../ui/field";
import type { MenuEntry } from "../ui/menu";
import { AddLine, Sortable, type SortableRow } from "../ui/sortable";
import { Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * The Directory's fraternal order, edited on the phone (#6529, Paul's
 * decisions 4 and 6 of 2026-12-07): Actives sorted in the chapter's order,
 * as one list of class headings and members. **Edit order** opens it for a
 * holder of `members:order`; each member then has a six-dot grip, and is
 * dragged to a place in their class or into another class (which is how a
 * member gets a class). A drop saves at once and offers Undo. Outside the
 * mode a tap opens the profile and a swipe scrolls, so there are no grips.
 *
 * The class tools live here too, the order's one home: a class heading's
 * "..." renames it, moves it up or down, or deletes it, and its grip drags
 * the class to its place among the classes (oldest first); "Add <class>" is
 * the list's last row. Settings › Members and invites › Pledge class no
 * longer orders anything and links here (`./order-path`).
 */

/** The order view's words (#6529). */
export const ORDER_WORDS = {
  editOrder: "Edit order",
  done: "Done",
  hint: "Drag a member to their place, or into another class. Each move saves at once.",
  moved: (name: string) => `Moved ${name}`,
  moveFailed: (name: string) => `Couldn't move ${name}`,
  conflict: "Someone changed this order. Reload and try again.",
  undoFailed: "Couldn't undo the move",
  rename: PLEDGE_CLASS_SETTINGS_COPY.rename,
  renameTitle: (name: string) => `Rename ${name}`,
  save: "Save",
  nameFirst: "Type a name first",
  moveUp: SORTABLE_WORDS.moveUp,
  moveDown: SORTABLE_WORDS.moveDown,
  /** Members with no class are ordered by name and hold no place. */
  noClassLine: "By name, with no number",
} as const;

/** What a refused write says: a 409 is someone else's change. */
function failLine(error: unknown, fallback: string): string {
  return statusOf(error) === 409 ? ORDER_WORDS.conflict : fallback;
}

type Line =
  | {
      kind: "class";
      key: string;
      /** `null` for the heading of members with no class. */
      entry: PledgeClass | null;
      title: string;
      count: number;
    }
  | { kind: "member"; key: string; row: DirectoryRow };

/**
 * Where a member dropped at `to` in `lines` (already moved) lands: the class
 * heading above them and their index among its members, or `null` when it
 * is the heading of members with no class, which takes no drop. Above every
 * heading is the first class's first place.
 */
function dropTarget(
  lines: readonly Line[],
  to: number,
): { classId: string; index: number } | null {
  for (let at = to - 1; at >= 0; at -= 1) {
    const line = lines[at]!;
    if (line.kind !== "class") continue;
    return line.entry ? { classId: line.entry.id, index: to - at - 1 } : null;
  }
  const first = lines.find((line) => line.kind === "class");
  return first?.kind === "class" && first.entry
    ? { classId: first.entry.id, index: 0 }
    : null;
}

export function OrderEditor({ dir }: { dir: Directory }) {
  const classOrder = usePledgeClassOrder({ enabled: true }, () =>
    toast({ line: MEMBERS_PAGE_WORDS.orderFailed }),
  );
  const create = useCreatePledgeClass();
  const faces = useMemberDisplayNames();
  const { isOffline } = useConnection();
  const [pending, setPending] = useState<Line[] | null>(null);
  const [renaming, setRenaming] = useState<PledgeClass | null>(null);
  const [deleting, setDeleting] = useState<PledgeClass | null>(null);
  const tools = dir.can.order;
  const classes = classOrder.classes;

  const counts = useMemo(
    () =>
      classMemberCounts(
        (dir.read.data ?? []) as readonly { pledge_class_id?: string | null }[],
      ),
    [dir.read.data],
  );
  const drawn = useMemo(() => {
    const sections = new Map(
      dir.classSections.map((section) => [section.key, section]),
    );
    const out: Line[] = [];
    for (const entry of classes) {
      const rows = sections.get(entry.id)?.rows ?? [];
      out.push({
        kind: "class",
        key: `class:${entry.id}`,
        entry,
        title: entry.name,
        count: rows.length,
      });
      for (const row of rows) {
        out.push({ kind: "member", key: row.member.user_id, row });
      }
    }
    const none = sections.get("none");
    if (none && none.rows.length > 0) {
      out.push({
        kind: "class",
        key: "class:none",
        entry: null,
        title: none.title,
        count: none.rows.length,
      });
      for (const row of none.rows) {
        out.push({ kind: "member", key: row.member.user_id, row });
      }
    }
    return out;
  }, [classes, dir.classSections]);
  const lines = pending ?? drawn;

  const refuseOffline = () => {
    if (isOffline) toast({ line: MEMBERS_PAGE_WORDS.offline });
    return isOffline;
  };

  const moveClass = (entry: PledgeClass, to: number) => {
    const from = classes.findIndex((each) => each.id === entry.id);
    if (from < 0 || to < 0 || to >= classes.length || to === from) return;
    if (refuseOffline()) return;
    classOrder.move(from, to);
  };

  const dropMember = (row: DirectoryRow, next: Line[], to: number) => {
    const target = dropTarget(next, to);
    if (!target || refuseOffline()) return;
    setPending(next);
    dir.order
      .drop(row.member.user_id, target.classId, target.index)
      .then((undo) => {
        if (!undo) return;
        toast({
          line: ORDER_WORDS.moved(row.name),
          action: {
            label: TOAST_UNDO_WORD,
            onAction: () =>
              void undo().catch((error: unknown) =>
                toast({ line: failLine(error, ORDER_WORDS.undoFailed) }),
              ),
          },
        });
      })
      .catch((error: unknown) =>
        toast({ line: failLine(error, ORDER_WORDS.moveFailed(row.name)) }),
      )
      .finally(() => setPending(null));
  };

  const onMove = (from: number, to: number) => {
    const line = lines[from];
    if (!line) return;
    const next = movedList(lines, from, to);
    if (line.kind === "member") {
      dropMember(line.row, next, to);
      return;
    }
    // A class heading dragged: its place among the classes is how many
    // class headings now stand above it.
    if (!line.entry) return;
    const place = next
      .slice(0, to)
      .filter((each) => each.kind === "class" && each.entry).length;
    moveClass(line.entry, place);
  };

  // A screen reader's Move up and Move down: a member one row, a class one
  // place among the classes.
  const onStep = (index: number, direction: "up" | "down"): string | null => {
    const line = lines[index];
    if (!line) return null;
    const by = direction === "up" ? -1 : 1;
    if (line.kind === "member") {
      const to = index + by;
      if (to < 0 || to >= lines.length) return null;
      dropMember(line.row, movedList(lines, index, to), to);
      return null;
    }
    if (!line.entry) return null;
    const from = classes.findIndex((each) => each.id === line.entry!.id);
    moveClass(line.entry, from + by);
    return from + by >= 0 && from + by < classes.length
      ? SORTABLE_WORDS.movedTo(line.title, from + by + 1, classes.length)
      : null;
  };

  if (classOrder.read.data === undefined) {
    return (
      <Skeleton label={dir.orderWord}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
      </Skeleton>
    );
  }

  const rows: SortableRow[] = lines.map((line) => {
    if (line.kind === "class") {
      const entry = line.entry;
      const at = entry ? classes.findIndex((each) => each.id === entry.id) : -1;
      const menu: MenuEntry[] | undefined =
        entry && tools
          ? [
              {
                label: ORDER_WORDS.rename,
                icon: "edit",
                disabled: isOffline,
                onSelect: () => setRenaming(entry),
              },
              ...(at > 0
                ? [
                    {
                      label: ORDER_WORDS.moveUp,
                      icon: "pinToTop" as const,
                      disabled: isOffline || classOrder.saving,
                      onSelect: () => moveClass(entry, at - 1),
                    },
                  ]
                : []),
              ...(at >= 0 && at < classes.length - 1
                ? [
                    {
                      label: ORDER_WORDS.moveDown,
                      icon: "unpinFromTop" as const,
                      disabled: isOffline || classOrder.saving,
                      onSelect: () => moveClass(entry, at + 1),
                    },
                  ]
                : []),
              "separator" as const,
              {
                label: `Delete ${entry.name}`,
                icon: "delete",
                danger: true,
                disabled: isOffline,
                onSelect: () => setDeleting(entry),
              },
            ]
          : undefined;
      return {
        key: line.key,
        label: line.title,
        title: line.title,
        titleControl: (
          <Text style={styles.heading} accessibilityRole="header">
            {line.title}
          </Text>
        ),
        meta: entry ? memberCountLabel(line.count) : ORDER_WORDS.noClassLine,
        menu,
      };
    }
    const { row } = line;
    const userId = row.member.user_id;
    return {
      key: line.key,
      label: row.name,
      title: row.name,
      meta: row.lineReady ? (row.line ?? undefined) : undefined,
      lead: (
        <View style={styles.lead}>
          <Text style={styles.rank} importantForAccessibility="no">
            {row.rank === null ? "" : String(row.rank)}
          </Text>
          <Face
            name={row.name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
          />
        </View>
      ),
    };
  });

  const full = classes.length >= PLEDGE_CLASSES_MAX;
  return (
    <View style={styles.body}>
      <Text style={styles.hint}>{ORDER_WORDS.hint}</Text>
      <Sortable
        label={dir.orderWord}
        rows={rows}
        movable={!isOffline}
        waiting={dir.order.saving || classOrder.saving}
        onMove={onMove}
        onStep={onStep}
      >
        {tools ? (
          <AddLine
            label={addPledgeClassLabel(dir.classWord)}
            placeholder={addPledgeClassLabel(dir.classWord)}
            maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
            ruled={rows.length > 0}
            disabled={full || create.isPending || isOffline}
            onAdd={(typed) => {
              const name = typed.trim();
              if (!name || refuseOffline()) return false;
              create
                .mutateAsync(name)
                .catch(() =>
                  toast({ line: MEMBERS_PAGE_WORDS.addFailed(name) }),
                );
              return true;
            }}
          />
        ) : null}
      </Sortable>
      {full && tools ? (
        <Text style={styles.hint}>
          {MEMBERS_PAGE_WORDS.classFull(PLEDGE_CLASSES_MAX)}
        </Text>
      ) : null}
      <RenameDialog entry={renaming} onClose={() => setRenaming(null)} />
      <DeleteClassDialog
        entry={deleting}
        count={deleting ? (counts.get(deleting.id) ?? 0) : null}
        onClose={() => setDeleting(null)}
      />
    </View>
  );
}

/** Rename a class: its name in one field, saved on Save. */
function RenameDialog({
  entry,
  onClose,
}: {
  entry: PledgeClass | null;
  onClose: () => void;
}) {
  const rename = useRenamePledgeClass();
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? entry?.name ?? "";
  const close = () => {
    setTyped(null);
    onClose();
  };
  const save = () => {
    if (!entry) return;
    const name = value.trim();
    close();
    if (!name || name === entry.name) return;
    rename
      .mutateAsync({ id: entry.id, name })
      .catch(() =>
        toast({ line: MEMBERS_PAGE_WORDS.renameFailed(entry.name) }),
      );
  };
  return (
    <Dialog
      open={entry !== null}
      onClose={close}
      title={ORDER_WORDS.renameTitle(entry?.name ?? "")}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            size="base"
            variant="main"
            label={ORDER_WORDS.save}
            unmet={value.trim().length === 0 ? ORDER_WORDS.nameFirst : null}
            onPress={save}
          />
        </>
      }
    >
      <TextField
        size="base"
        accessibilityLabel={ORDER_WORDS.rename}
        value={value}
        onChangeText={setTyped}
        maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </Dialog>
  );
}

/** Delete a class, confirmed with how many members it leaves without one. */
function DeleteClassDialog({
  entry,
  count,
  onClose,
}: {
  entry: PledgeClass | null;
  count: number | null;
  onClose: () => void;
}) {
  const del = useDeletePledgeClass();
  const { isOffline } = useConnection();
  const words = deletePledgeClassConfirm(entry?.name ?? "", count);
  const confirm = () => {
    if (!entry) return;
    onClose();
    if (isOffline) {
      toast({ line: MEMBERS_PAGE_WORDS.offline });
      return;
    }
    del
      .mutateAsync(entry.id)
      .catch(() =>
        toast({ line: MEMBERS_PAGE_WORDS.deleteFailed(entry.name) }),
      );
  };
  return (
    <Dialog
      open={entry !== null}
      onClose={onClose}
      title={words.title}
      line={words.body}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            size="base"
            variant="danger"
            label={words.action}
            onPress={confirm}
          />
        </>
      }
    />
  );
}

/**
 * Add a chapter's first class (the Directory's "..." while it keeps none,
 * so there is no order view yet to add one in). `onAdded` opens the order.
 */
export function AddClassDialog({
  open,
  classWord,
  onClose,
  onAdded,
}: {
  open: boolean;
  classWord: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const create = useCreatePledgeClass();
  const { isOffline } = useConnection();
  const [typed, setTyped] = useState("");
  const close = () => {
    setTyped("");
    onClose();
  };
  const add = () => {
    const name = typed.trim();
    if (!name) return;
    close();
    if (isOffline) {
      toast({ line: MEMBERS_PAGE_WORDS.offline });
      return;
    }
    create
      .mutateAsync(name)
      .then(onAdded)
      .catch(() => toast({ line: MEMBERS_PAGE_WORDS.addFailed(name) }));
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={addPledgeClassLabel(classWord)}
      line={PLEDGE_CLASS_SETTINGS_COPY.empty}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            size="base"
            variant="main"
            label={ORDER_WORDS.save}
            unmet={typed.trim().length === 0 ? ORDER_WORDS.nameFirst : null}
            onPress={add}
          />
        </>
      }
    >
      <TextField
        size="base"
        accessibilityLabel={addPledgeClassLabel(classWord)}
        value={typed}
        onChangeText={setTyped}
        maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={add}
      />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[2.5] },
  hint: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
  },
  heading: { ...text("label", "semibold"), color: color.text },
  lead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rank: {
    ...text("meta"),
    minWidth: size.faceSmall,
    textAlign: "right",
    color: color.textMuted,
  },
});
