"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { askHistoryRowMeta, type AskThreadRow } from "@repo/hooks";
import { ASK_MADE_SYMBOLS } from "@repo/hooks/ask-symbols";
import { useAllAskThreads } from "@repo/hooks/use-all-ask-threads";
import {
  ASK_HISTORY_RENAME_MAX_LENGTH,
  ASK_THREADS_COPY,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField, TextField } from "@repo/ui/web/field";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Pane, paneEdgeClass } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { ASK_COLUMN_CLASS } from "./ask-column";
import { NewThreadButton } from "./ask-thread-pane";

/**
 * All threads (3E8, #7369; #8548; boards R11History, R15Ask's empty list and
 * delete dialog): every thread the member has with Frapp, beside the page.
 * The back arrow returns to the thread it was opened from, and the compose
 * symbol starts a new one.
 *
 * Rows are grouped by the day each thread was last asked in (Today,
 * Yesterday, a weekday, then the date), each with its time and how many
 * questions it holds, and a small symbol for each kind of thing it made. Each
 * row's ··· holds Rename (in place, up to 80 characters) and Delete thread (a
 * dialog first); one the server hasn't kept yet has neither. Past 15 threads
 * a search field sits above the list (Paul's pick on #4704).
 */
export function AskThreadsPane({
  currentKey,
  back,
  onOpen,
  onDeleted,
  onNew,
  onClose,
}: {
  /** The thread back returns to. */
  currentKey: string;
  back: { to: string; onBack: () => void };
  onOpen: (row: AskThreadRow) => void;
  onDeleted: (key: string) => void;
  onNew: () => void;
  /** Left out in a window too narrow for both, where back is the way out. */
  onClose?: () => void;
}) {
  const pane = useRef<HTMLElement>(null);
  // Escape and the first Tab are the pane's from the moment it opens, and
  // again when what held the focus went: a renamed row's field, a deleted row.
  const takeFocus = useCallback(
    () => pane.current?.focus({ preventScroll: true }),
    [],
  );
  useEffect(takeFocus, [takeFocus]);
  const deleted = useRef(false);
  const threads = useAllAskThreads({
    enabled: true,
    errorToast,
    onDeleted: (key) => {
      deleted.current = true;
      onDeleted(key);
    },
  });
  const { shows, failed, search, nothingFound, rename, remove } = threads;

  // In a window too narrow for both it takes the page's room.
  const width = onClose ? "side" : "fill";

  return (
    <Pane
      ref={pane}
      width={width}
      tabIndex={-1}
      aria-label={ASK_THREADS_COPY.title}
      className="fr:outline-none"
      onKeyDown={paneEscape(back.onBack)}
    >
      <PaneHeader
        compact
        title={ASK_THREADS_COPY.title}
        lead={<PaneBack {...back} />}
        action={<NewThreadButton onClick={onNew} />}
        onClose={onClose}
      />
      <div
        data-scroll-gutter
        className={cn(
          "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:pb-6",
          paneEdgeClass(width),
        )}
      >
        <div
          className={cn(
            ASK_COLUMN_CLASS,
            "fr:flex fr:flex-col fr:gap-5 fr:pt-2",
          )}
        >
          {failed ? <ErrorCard {...failed} /> : null}
          {shows === "loading" ? (
            <Skeleton label={ASK_THREADS_COPY.title}>
              <Group>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </Group>
            </Skeleton>
          ) : shows === "empty" ? (
            <EmptyPlace place="askThreads" onAdd={onNew} />
          ) : shows === "threads" ? (
            <>
              {search ? <SearchField size="base" {...search} /> : null}
              {nothingFound ? (
                <NothingFound {...nothingFound} />
              ) : (
                threads.days.map((day) => (
                  <section
                    key={day.key}
                    aria-label={day.label}
                    className="fr:flex fr:flex-col fr:gap-2"
                  >
                    <SectionHeader title={day.label} />
                    <Group>
                      {day.rows.map((row) =>
                        rename.row?.key === row.key ? (
                          <RenameRow
                            key={row.key}
                            row={row}
                            onSave={(title) => {
                              rename.close();
                              rename.save(row, title);
                            }}
                            onCancel={rename.close}
                            onKeyed={takeFocus}
                          />
                        ) : (
                          <ThreadRow
                            key={row.key}
                            row={row}
                            current={row.key === currentKey}
                            onOpen={() => onOpen(row)}
                            menu={threads.menuFor(row)}
                          />
                        ),
                      )}
                    </Group>
                  </section>
                ))
              )}
              <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
                {ASK_THREADS_COPY.kept}
              </p>
            </>
          ) : null}
        </div>
      </div>
      <Dialog
        open={remove.row !== null}
        onOpenChange={(next) => {
          if (!next) remove.close();
        }}
        busy={remove.pending}
        title={ASK_THREADS_COPY.deleteTitle}
        line={ASK_THREADS_COPY.deleteBody}
        onCloseAutoFocus={(event) => {
          if (!deleted.current) return;
          deleted.current = false;
          event.preventDefault();
          takeFocus();
        }}
        actions={
          <>
            <DialogCancel size="small" disabled={remove.pending} />
            <Button
              label={ASK_THREADS_COPY.confirmDelete}
              size="small"
              variant="danger"
              pending={remove.pending}
              onClick={remove.confirm}
            />
          </>
        }
      />
    </Pane>
  );
}

function ThreadRow({
  row,
  current,
  onOpen,
  menu,
}: {
  row: AskThreadRow;
  current: boolean;
  onOpen: () => void;
  menu: readonly MenuEntry[];
}) {
  return (
    <Row
      title={row.title}
      meta={askHistoryRowMeta(row)}
      track="All threads row"
      onOpen={onOpen}
      current={current}
      trailing={
        <>
          {row.made.map((kind) => (
            <span key={kind} className="fr:flex fr:text-text-muted">
              <Symbol name={ASK_MADE_SYMBOLS[kind]} size="small" />
              <span className="fr:sr-only">{ASK_THREADS_COPY.made[kind]}</span>
            </span>
          ))}
          {menu.length > 0 ? (
            <MoreMenu
              label={ASK_THREADS_COPY.more(row.title)}
              entries={menu}
              size="small"
            />
          ) : null}
        </>
      }
    />
  );
}

/** A row's name, edited where it stands: Enter or leaving saves, Escape doesn't. */
function RenameRow({
  row,
  onSave,
  onCancel,
  onKeyed,
}: {
  row: AskThreadRow;
  onSave: (title: string) => void;
  onCancel: () => void;
  /** Ended by a key, so the focus was still in the field. */
  onKeyed: () => void;
}) {
  const [value, setValue] = useState(row.title);
  const field = useRef<HTMLInputElement>(null);
  // Escape and Enter end the edit before the blur does, so it saves once.
  const done = useRef(false);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) onSave(value);
    else onCancel();
  };
  return (
    <div
      role="listitem"
      className="fr:border-t fr:border-line fr:px-control-inset fr:py-2 fr:first:border-t-0"
    >
      <TextField
        ref={field}
        size="base"
        aria-label={ASK_THREADS_COPY.renameLabel}
        value={value}
        maxLength={ASK_HISTORY_RENAME_MAX_LENGTH}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
            onKeyed();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
            onKeyed();
          }
        }}
      />
    </div>
  );
}
