"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  DIRECTORY_WORDS,
  MEMBERS_PAGE_WORDS,
  classMemberCounts,
  usePledgeClassOrder,
  useCreatePledgeClass,
  useDeletePledgeClass,
  useRenamePledgeClass,
  type Directory,
  type DirectoryRow,
  type PledgeClass,
  orderViewDrop,
} from "@repo/hooks";
import { fraternalOrderErrorCopy, failureLine } from "@repo/hooks/error-copy";
import {
  CONTROL_WORDS,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  FRATERNAL_ORDER_WORDS,
  PLEDGE_CLASS_SETTINGS_COPY,
  PLEDGE_CLASSES_MAX,
  TOAST_UNDO_WORD,
  addPledgeClassLabel,
  deletePledgeClassConfirm,
  moreLabel,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useRefuseOffline } from "../settings/members-parts";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine } from "../ui/sortable";
import { useSortableList } from "../ui/sortable-list";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { MemberRow } from "./member-rows";

/** The order view's words, shared with the phone's (`@repo/validation`). */
export const ORDER_VIEW_WORDS = FRATERNAL_ORDER_WORDS;

type Section = {
  /** The class's id, or `"none"` for members with no class. */
  key: string;
  title: string;
  rows: readonly DirectoryRow[];
  /** The class, for its tools; `null` for the no-class section. */
  entry: PledgeClass | null;
};

type Item =
  | { kind: "head"; section: Section }
  | { kind: "row"; row: DirectoryRow; section: Section };

/**
 * The Directory's order view (#6529): the Actives sorted by the chapter's
 * word for its order, one section per class, oldest first, each row led by
 * its place in the whole chapter.
 *
 * A holder of `members:order` gets a six-dot grip on every row, always
 * shown (decision 5), with no filter or search on (`dir.order.draggable`).
 * A member is dragged within a class, or into another class, which gives
 * them that class; members with no class can be dragged into one, never
 * the other way. A drop saves at once and its toast offers Undo, as
 * Linear's and Notion's reorders do. The grip is also the keyboard's way
 * in: the up and down arrows move its row one place, past a class's
 * heading into the next class.
 *
 * The same officers keep the class tools here (decision 3, the one home):
 * a class's heading has its own grip to drag the class among the others
 * (its arrows move it one class), and its "..." renames or deletes it;
 * "Add" ends the list. Settings › Pledge class keeps only the @mention
 * switches and points here.
 *
 * Every row is one list for the drag (`useSortableList`), headings
 * included, so a row dropped just under a heading lands first in that
 * class. Empty classes are drawn while the grips are, so a member can be
 * dropped into one.
 */
export function OrderView({
  dir,
  openId,
  onOpen,
}: {
  dir: Directory;
  openId: string | null;
  onOpen: (userId: string) => void;
}) {
  const { isOffline } = useNetwork();
  const refuseOffline = useRefuseOffline();
  const tools = dir.can.order;
  const classOrder = usePledgeClassOrder({ enabled: tools }, (error) =>
    errorToast({
      line: failureLine(error, MEMBERS_PAGE_WORDS.orderFailed),
      track: "order-view: order failed",
    }),
  );
  const draggable = dir.order.draggable && !isOffline;
  const sections = useMemo<Section[]>(() => {
    const byId = new Map(classOrder.classes.map((entry) => [entry.id, entry]));
    if (!dir.order.draggable || !classOrder.read.data) {
      return dir.classSections.map((section) => ({
        ...section,
        entry: byId.get(section.key) ?? null,
      }));
    }
    const drawn = new Map(dir.classSections.map((s) => [s.key, s]));
    const none = drawn.get("none");
    return [
      ...classOrder.classes.map((entry) => ({
        key: entry.id,
        title: entry.name,
        rows: drawn.get(entry.id)?.rows ?? [],
        entry,
      })),
      ...(none ? [{ ...none, entry: null }] : []),
    ];
  }, [
    dir.order.draggable,
    dir.classSections,
    classOrder.classes,
    classOrder.read.data,
  ]);

  const items = useMemo<Item[]>(
    () =>
      sections.flatMap((section) => [
        { kind: "head" as const, section },
        ...section.rows.map((row) => ({ kind: "row" as const, row, section })),
      ]),
    [sections],
  );
  // Where each section's heading sits in `items`; its rows follow it.
  const heads = useMemo(() => {
    const out: number[] = [];
    let next = 0;
    for (const section of sections) {
      out.push(next);
      next += 1 + section.rows.length;
    }
    return out;
  }, [sections]);
  const classCount = sections.filter((s) => s.entry).length;

  const refocus = useRefocus();
  const remove = useClassRemoval(dir);
  const [renaming, setRenaming] = useState<PledgeClass | null>(null);

  async function dropRow(row: DirectoryRow, to: Section, at: number) {
    if (refuseOffline()) return;
    const userId = row.member.user_id;
    try {
      const undo = await dir.order.drop(userId, to.key, at);
      refocus(userId);
      if (!undo) return;
      toast({
        line: ORDER_VIEW_WORDS.moved(row.name),
        track: "order-view: moved",
        action: {
          label: TOAST_UNDO_WORD,
          onAction: () => {
            undo().catch((error: unknown) =>
              errorToast({
                line: orderError(error, ORDER_VIEW_WORDS.undoFailed),
                track: "order-view: order error",
              }),
            );
          },
        },
      });
    } catch (error) {
      errorToast({
        line: orderError(error, ORDER_VIEW_WORDS.moveFailed(row.name)),
        track: "order-view: order error",
      });
    }
  }

  function shiftClassTo(section: Section, to: number) {
    if (!section.entry || refuseOffline()) return;
    const from = classOrder.classes.findIndex((c) => c.id === section.key);
    if (from < 0 || to < 0 || to >= classOrder.classes.length || to === from) {
      return;
    }
    classOrder.move(from, to);
    refocus(`class:${section.key}`);
  }

  const sortable = useSortableList({
    count: items.length,
    disabled: !draggable || dir.order.saving || classOrder.saving,
    onMove: (from, to) => {
      const item = items[from];
      if (!item) return;
      const drop = orderViewDrop(
        items.map((each) =>
          each.kind === "head"
            ? { heading: true, classId: each.section.entry?.id ?? null }
            : { heading: false },
        ),
        from,
        to,
      );
      if (!drop) return;
      if (drop.kind === "class") {
        if (item.kind === "head") shiftClassTo(item.section, drop.place);
        return;
      }
      const target = sections.find((each) => each.entry?.id === drop.classId);
      if (item.kind === "row" && target) {
        void dropRow(item.row, target, drop.index);
      }
    },
  });

  // A class heading's arrows move the class one place, not one row.
  function headKeys(
    event: KeyboardEvent<HTMLButtonElement>,
    section: Section,
    fallback: (event: KeyboardEvent<HTMLElement>) => void,
  ) {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const from = classOrder.classes.findIndex((c) => c.id === section.key);
      shiftClassTo(section, from + (event.key === "ArrowUp" ? -1 : 1));
      return;
    }
    fallback(event);
  }

  return (
    <>
      {sections.map((section, place) => {
        const headIndex = heads[place] ?? 0;
        const rowStart = headIndex + 1;
        const headDragging = sortable.dragging === headIndex;
        const headGrip =
          draggable && section.entry && classCount > 1
            ? sortable.handleProps(headIndex, section.title)
            : null;
        return (
          <section key={section.key} className="fr:flex fr:flex-col fr:gap-2">
            <div
              ref={sortable.rowRef(headIndex)}
              style={sortable.rowStyle(headIndex)}
              className={cn(
                "fr:flex fr:items-center fr:gap-1",
                headDragging
                  ? "fr:rounded-chip fr:bg-held fr:shadow-float"
                  : "fr:transition-transform fr:duration-micro fr:motion-reduce:transition-none",
              )}
            >
              {headGrip ? (
                <button
                  type="button"
                  {...headGrip}
                  data-order-grip={`class:${section.key}`}
                  onKeyDown={(event) =>
                    headKeys(event, section, headGrip.onKeyDown)
                  }
                  className={GRIP_CLASS}
                >
                  <S.grip aria-hidden="true" className="fr:size-icon-small" />
                </button>
              ) : null}
              <SectionHeader
                className="fr:flex-1"
                title={section.title}
                count={section.rows.length}
                action={
                  tools && section.entry ? (
                    <MoreMenu
                      size="small"
                      label={moreLabel(section.title)}
                      entries={classMenu(section.entry, isOffline, {
                        rename: setRenaming,
                        remove: remove.ask,
                      })}
                    />
                  ) : undefined
                }
              />
            </div>
            {section.rows.length > 0 ? (
              <div
                role="list"
                aria-label={section.title}
                className={cn(
                  ORDER_GROUP_CLASS,
                  // A dragged row is drawn over its neighbours' groups.
                  sortable.dragging === null
                    ? "fr:overflow-hidden"
                    : "fr:overflow-visible",
                )}
              >
                {section.rows.map((row, offset) => {
                  const at = rowStart + offset;
                  const dragging = sortable.dragging === at;
                  const handle = draggable
                    ? sortable.handleProps(at, row.name)
                    : null;
                  return (
                    <div
                      key={row.member.user_id}
                      role="presentation"
                      ref={sortable.rowRef(at)}
                      style={sortable.rowStyle(at)}
                      className={cn(
                        "fr:border-t fr:border-line fr:first:border-t-0",
                        dragging
                          ? "fr:bg-held fr:shadow-float"
                          : "fr:transition-transform fr:duration-micro fr:motion-reduce:transition-none",
                      )}
                    >
                      <MemberRow
                        row={row}
                        previousRank={section.rows[offset - 1]?.rank ?? null}
                        openId={openId}
                        onOpen={onOpen}
                        ranked
                        grip={
                          handle ? (
                            <button
                              type="button"
                              {...handle}
                              data-order-grip={row.member.user_id}
                              className={cn(
                                GRIP_CLASS,
                                "fr:relative fr:z-sticky",
                              )}
                            >
                              <S.grip
                                aria-hidden="true"
                                className="fr:size-icon-small"
                              />
                            </button>
                          ) : undefined
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
      {tools ? (
        <NewClassLine count={classCount} classWord={dir.classWord} />
      ) : null}
      {renaming ? (
        <RenameDialog entry={renaming} onClose={() => setRenaming(null)} />
      ) : null}
      {remove.dialog}
    </>
  );
}

/**
 * `Group`'s surface, drawn here because a row being dragged has to show
 * outside its class's group, which `Group` clips.
 */
const ORDER_GROUP_CLASS =
  "fr:rounded-group fr:border fr:border-line fr:bg-raised";

const GRIP_CLASS = cn(
  "fr:grid fr:h-control fr:w-6 fr:shrink-0 fr:cursor-grab fr:touch-none fr:place-items-center fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint fr:hover:text-text-muted fr:active:cursor-grabbing fr:disabled:cursor-default",
  FOCUS_CLASS,
);

/** What a failed drop or Undo says: a 409 is someone else's change. */
export const orderError = fraternalOrderErrorCopy;

function classMenu(
  entry: PledgeClass,
  isOffline: boolean,
  on: {
    rename: (entry: PledgeClass) => void;
    remove: (entry: PledgeClass) => void;
  },
): MenuEntry[] {
  return [
    {
      label: PLEDGE_CLASS_SETTINGS_COPY.rename,
      icon: <S.edit aria-hidden="true" />,
      disabled: isOffline,
      onSelect: () => on.rename(entry),
    },
    {
      label: ORDER_VIEW_WORDS.delete(entry.name),
      track: "order-view: delete",
      icon: <S.delete aria-hidden="true" />,
      danger: true,
      disabled: isOffline,
      onSelect: () => on.remove(entry),
    },
  ];
}

/** Puts the focus back on a moved row's or class's grip once the list has redrawn. */
function useRefocus(): (key: string) => void {
  const frame = useRef(0);
  useEffect(() => {
    const pending = frame;
    return () => cancelAnimationFrame(pending.current);
  }, []);
  return (key: string) => {
    if (!document.activeElement?.hasAttribute("data-order-grip")) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      for (const grip of document.querySelectorAll<HTMLElement>(
        "[data-order-grip]",
      )) {
        if (grip.dataset.orderGrip === key) grip.focus();
      }
    });
  };
}

/** The list's last line: a new class goes at the end, the newest. */
function NewClassLine({
  count,
  classWord,
}: {
  count: number;
  classWord: string;
}) {
  const create = useCreatePledgeClass();
  const refuseOffline = useRefuseOffline();
  const full = count >= PLEDGE_CLASSES_MAX;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <Group>
        <AddLine
          label={addPledgeClassLabel(classWord)}
          placeholder={addPledgeClassLabel(classWord)}
          maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
          disabled={full || create.isPending}
          onAdd={(typed) => {
            const name = typed.trim();
            if (!name || refuseOffline()) return false;
            create.mutateAsync(name).catch((error: unknown) =>
              errorToast({
                line: failureLine(error, MEMBERS_PAGE_WORDS.addFailed(name)),
                track: "order-view: error copy",
              }),
            );
            return true;
          }}
        />
      </Group>
      {full ? (
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {MEMBERS_PAGE_WORDS.classFull(PLEDGE_CLASSES_MAX)}
        </p>
      ) : null}
    </div>
  );
}

/** Rename: a short question, so a centred dialog (rulebook § 9). */
function RenameDialog({
  entry,
  onClose,
}: {
  entry: PledgeClass;
  onClose: () => void;
}) {
  const rename = useRenamePledgeClass();
  const refuseOffline = useRefuseOffline();
  const [name, setName] = useState(entry.name);
  const trimmed = name.trim();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmed || refuseOffline()) return;
    if (trimmed === entry.name) {
      onClose();
      return;
    }
    rename
      .mutateAsync({ id: entry.id, name: trimmed })
      .then(onClose)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, MEMBERS_PAGE_WORDS.renameFailed(entry.name)),
          track: "order-view: error copy",
        }),
      );
  };
  return (
    <Dialog
      track="order-view: rename title"
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={ORDER_VIEW_WORDS.renameTitle(entry.name)}
    >
      <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4">
        <Field label={DIRECTORY_WORDS.nameLabel}>
          <TextField
            size="base"
            value={name}
            maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            autoComplete="off"
          />
        </Field>
        <div className="fr:flex fr:justify-end fr:gap-2">
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            type="submit"
            unmet={trimmed ? null : ORDER_VIEW_WORDS.nameFirst}
            pending={rename.isPending}
          >
            {ORDER_VIEW_WORDS.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Delete, confirmed with how many members it leaves without one. */
function useClassRemoval(dir: Directory) {
  const del = useDeletePledgeClass();
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState<PledgeClass | null>(null);
  const [open, setOpen] = useState(false);
  const members = dir.read.data;
  const count =
    asking && members ? (classMemberCounts(members).get(asking.id) ?? 0) : null;
  const words = deletePledgeClassConfirm(asking?.name ?? "", count);
  const confirm = () => {
    if (!asking) return;
    const entry = asking;
    setOpen(false);
    if (refuseOffline()) return;
    del.mutateAsync(entry.id).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, MEMBERS_PAGE_WORDS.deleteFailed(entry.name)),
        track: "order-view: error copy",
      }),
    );
  };
  return {
    ask: (entry: PledgeClass) => {
      setAsking(entry);
      setOpen(true);
    },
    dialog: (
      <Dialog
        track="order-view: words title"
        open={open}
        onOpenChange={setOpen}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              track="order-view: words action"
              variant="danger"
              onClick={confirm}
            >
              {words.action}
            </Button>
          </>
        }
      />
    ),
  };
}
