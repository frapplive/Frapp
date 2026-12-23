"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  askHistoryRowMeta,
  groupAskHistory,
  useAskThreadRows,
  useDeleteAskConversation,
  useRenameAskConversation,
  type AskThreadRow,
} from "@repo/hooks";
import {
  ASK_HISTORY_RENAME_MAX_LENGTH,
  ASK_THREADS_COPY,
  ASK_THREADS_SEARCH_FROM,
  filterAskHistory,
  type AskHistoryMade,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { SearchField, TextField } from "../ui/field";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, paneEdgeClass } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S, type SymbolIcon } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ASK_COLUMN_CLASS } from "./ask-column";
import { NewThreadButton } from "./ask-thread-pane";

/** The symbol each kind of thing a thread made shows as (R11History). */
const MADE_ICONS: Record<AskHistoryMade, SymbolIcon> = {
  event: S.calendar,
  task: S.done,
  points: S.star,
};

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
  const list = useAskThreadRows({ enabled: true });
  const rename = useRenameAskConversation();
  const remove = useDeleteAskConversation();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AskThreadRow | null>(null);
  const pane = useRef<HTMLElement>(null);
  // Escape and the first Tab are the pane's from the moment it opens, and
  // again when what held the focus went: a renamed row's field, a deleted row.
  const takeFocus = useCallback(
    () => pane.current?.focus({ preventScroll: true }),
    [],
  );
  useEffect(takeFocus, [takeFocus]);
  const deleted = useRef(false);

  // In a window too narrow for both it takes the page's room.
  const width = onClose ? "side" : "fill";
  const { rows } = list;
  const searching = rows.length > ASK_THREADS_SEARCH_FROM;
  const shown = useMemo(
    () => (searching ? filterAskHistory(rows, query) : rows),
    [rows, query, searching],
  );
  const days = useMemo(() => groupAskHistory(shown), [shown]);

  function saveName(row: AskThreadRow, title: string) {
    setEditing(null);
    const name = title.replace(/\s+/g, " ").trim();
    if (!name || name === row.title || !row.conversationId) return;
    rename.mutate(
      { id: row.conversationId, title: name },
      {
        onError: (error) =>
          errorToast({
            line: failureLine(error, ASK_THREADS_COPY.renameFailed),
            track: "ask-threads: rename failed",
          }),
      },
    );
  }

  function confirmDelete() {
    const row = deleting;
    if (!row?.conversationId) return;
    remove.mutate(row.conversationId, {
      onSuccess: () => {
        deleted.current = true;
        setDeleting(null);
        onDeleted(row.key);
      },
      onError: (error) =>
        errorToast({
          line: failureLine(error, ASK_THREADS_COPY.deleteFailed),
          track: "ask-threads: delete failed",
        }),
    });
  }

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
          {list.isError ? (
            <ErrorCard
              title={ASK_THREADS_COPY.loadFailed}
              error={list.error}
              onRetry={list.refetch}
              retrying={list.isFetching}
            />
          ) : null}
          {list.isPending ? (
            <Skeleton label={ASK_THREADS_COPY.title}>
              <Group>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </Group>
            </Skeleton>
          ) : rows.length === 0 ? (
            list.isError ? null : (
              <div className="fr:flex fr:flex-col fr:items-center fr:gap-1 fr:py-16 fr:text-center">
                <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
                  {ASK_THREADS_COPY.empty}
                </p>
                <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                  {ASK_THREADS_COPY.kept}
                </p>
              </div>
            )
          ) : (
            <>
              {searching ? (
                <SearchField
                  size="base"
                  value={query}
                  onChange={setQuery}
                  placeholder={ASK_THREADS_COPY.search}
                />
              ) : null}
              {days.length === 0 ? (
                <Group>
                  <EmptyLine>{ASK_THREADS_COPY.noMatch}</EmptyLine>
                </Group>
              ) : (
                days.map((day) => (
                  <section
                    key={day.key}
                    aria-label={day.label}
                    className="fr:flex fr:flex-col fr:gap-2"
                  >
                    <h2 className="fr:m-0 fr:px-1 fr:text-label fr:font-semibold fr:text-text-muted">
                      {day.label}
                    </h2>
                    <Group>
                      {day.rows.map((row) =>
                        editing === row.key ? (
                          <RenameRow
                            key={row.key}
                            row={row}
                            onSave={(title) => saveName(row, title)}
                            onCancel={() => setEditing(null)}
                            onKeyed={takeFocus}
                          />
                        ) : (
                          <ThreadRow
                            key={row.key}
                            row={row}
                            current={row.key === currentKey}
                            onOpen={() => onOpen(row)}
                            onRename={() => setEditing(row.key)}
                            onDelete={() => setDeleting(row)}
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
          )}
        </div>
      </div>
      <Dialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next && !remove.isPending) setDeleting(null);
        }}
        title={ASK_THREADS_COPY.deleteTitle}
        line={deleting ? ASK_THREADS_COPY.deleteBody(deleting.title) : null}
        onCloseAutoFocus={(event) => {
          if (!deleted.current) return;
          deleted.current = false;
          event.preventDefault();
          takeFocus();
        }}
        actions={
          <>
            <Button
              size="small"
              onClick={() => setDeleting(null)}
              disabled={remove.isPending}
            >
              {ASK_THREADS_COPY.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              pending={remove.isPending}
              onClick={confirmDelete}
            >
              {ASK_THREADS_COPY.confirmDelete}
            </Button>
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
  onRename,
  onDelete,
}: {
  row: AskThreadRow;
  current: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const entries: MenuEntry[] = [
    {
      label: ASK_THREADS_COPY.rename,
      icon: <S.edit aria-hidden="true" />,
      onSelect: onRename,
    },
    "separator",
    {
      label: ASK_THREADS_COPY.delete,
      icon: <S.delete aria-hidden="true" />,
      onSelect: onDelete,
      danger: true,
    },
  ];
  return (
    <Row
      title={row.title}
      meta={askHistoryRowMeta(row)}
      track="All threads row"
      onOpen={onOpen}
      current={current}
      trailing={
        <>
          {row.made.map((kind) => {
            const Icon = MADE_ICONS[kind];
            return (
              <span key={kind} className="fr:flex fr:text-text-muted">
                <Icon aria-hidden="true" className="fr:size-icon-small" />
                <span className="fr:sr-only">
                  {ASK_THREADS_COPY.made[kind]}
                </span>
              </span>
            );
          })}
          {row.conversationId ? (
            <MoreMenu
              label={ASK_THREADS_COPY.more(row.title)}
              entries={entries}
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
