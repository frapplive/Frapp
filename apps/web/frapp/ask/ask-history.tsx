"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  askHistoryRowMeta,
  groupAskHistory,
  useAskConversations,
  useDeleteAskConversation,
  useOpenAskConversation,
  useRenameAskConversation,
  type AskConversationRead,
  type AskConversationRow,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_HISTORY_COPY,
  ASK_HISTORY_RENAME_MAX_LENGTH,
  ASK_HISTORY_SEARCH_FROM,
  filterAskHistory,
  type AskHistoryMade,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { SearchField, TextField } from "../ui/field";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S, type SymbolIcon } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Wordmark } from "../ui/wordmark";

/** The column every part of Ask keeps to (R11History). */
const COLUMN_CLASS = "fr:mx-auto fr:w-full fr:max-w-ask-column";

/** The symbol each kind of thing a chat made shows as (R11History). */
const MADE_ICONS: Record<AskHistoryMade, SymbolIcon> = {
  event: S.calendar,
  task: S.done,
  points: S.star,
};

/**
 * Ask History on the web (3E8, #7369; boards R11History, R15Ask's empty
 * History and delete dialog): the member's kept chats with Frapp, opened
 * from the small round History button in Ask's header, as its own view.
 * The header reads Frapp Intelligence › History; the first step goes back
 * to the conversation, and the compose icon starts a new one.
 *
 * Rows are grouped by the day each chat was last opened (Today, Yesterday, a
 * weekday, then the date), each with its time and how many questions it
 * holds, and a small symbol for each kind of thing it made. Each row's ···
 * holds Rename (in place, up to 80 characters) and Delete conversation (a
 * dialog first). Past 15 chats a search field sits above the list (Paul's
 * pick on #4704). Opening a row reads the chat and puts it back on screen.
 */
export function AskHistoryPane({
  currentId,
  onBack,
  onNew,
  onOpen,
  onDeleted,
  onClose,
  width = "fill",
  compact = false,
}: {
  /** The thread on screen now, if it is kept. */
  currentId: string | null;
  onBack: () => void;
  onNew: () => void;
  /** A thread was read: put it on screen. */
  onOpen: (chat: AskConversationRead) => void;
  /** A thread was deleted: clear it if open or drawn in a channel (#8548). */
  onDeleted: (conversationId: string) => void;
  onClose?: () => void;
  /** `side` in the panel beside a page. */
  width?: "fill" | "side";
  /** In the panel beside a page: a side pane's header. */
  compact?: boolean;
}) {
  const list = useAskConversations();
  const rename = useRenameAskConversation();
  const remove = useDeleteAskConversation();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AskConversationRow | null>(null);
  // A read the member walked away from (Back, compose, Close) never opens:
  // leaving this view unmounts it, which drops the read in flight.
  const opener = useOpenAskConversation(onOpen);
  const { opening, failure: openFailure } = opener;

  const rows = useMemo(() => list.data ?? [], [list.data]);
  const searching = rows.length > ASK_HISTORY_SEARCH_FROM;
  const shown = useMemo(
    () => (searching ? filterAskHistory(rows, query) : rows),
    [rows, query, searching],
  );
  const days = useMemo(() => groupAskHistory(shown), [shown]);

  function back() {
    opener.cancel();
    onBack();
  }

  function saveName(row: AskConversationRow, title: string) {
    setEditing(null);
    const name = title.replace(/\s+/g, " ").trim();
    if (!name || name === row.title) return;
    rename.mutate(
      { id: row.id, title: name },
      {
        onError: (error) =>
          errorToast({
            line: failureLine(error, ASK_HISTORY_COPY.renameFailed),
            track: "ask-history: rename failed",
          }),
      },
    );
  }

  function confirmDelete() {
    const row = deleting;
    if (!row) return;
    remove.mutate(row.id, {
      onSuccess: () => {
        setDeleting(null);
        onDeleted(row.id);
      },
      onError: (error) =>
        errorToast({
          line: failureLine(error, ASK_HISTORY_COPY.deleteFailed),
          track: "ask-history: delete failed",
        }),
    });
  }

  return (
    <Pane width={width}>
      <PaneHeader
        compact={compact}
        title={ASK_HISTORY_COPY.title}
        path={{
          from: ASK_COPY.name,
          fromNode: <Wordmark role={compact ? "title" : "display"} />,
          onBack: back,
        }}
        action={
          <Button
            variant="main"
            glyph={<S.compose aria-hidden="true" />}
            onClick={() => {
              opener.cancel();
              onNew();
            }}
          >
            {ASK_COPY.new_thread}
          </Button>
        }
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
          className={cn(COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-5 fr:pt-2")}
        >
          {list.isPending ? (
            <Skeleton label={ASK_HISTORY_COPY.title}>
              <Group>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </Group>
            </Skeleton>
          ) : list.isError ? (
            <ErrorCard
              title={ASK_HISTORY_COPY.loadFailed}
              error={list.error}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : rows.length === 0 ? (
            <div className="fr:flex fr:flex-col fr:items-center fr:gap-1 fr:py-16 fr:text-center">
              <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
                {ASK_HISTORY_COPY.empty}
              </p>
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {ASK_HISTORY_COPY.kept}
              </p>
            </div>
          ) : (
            <>
              {searching ? (
                <SearchField
                  size="base"
                  value={query}
                  onChange={setQuery}
                  placeholder={ASK_HISTORY_COPY.search}
                />
              ) : null}
              {openFailure ? (
                <ErrorCard
                  title={
                    openFailure.gone
                      ? ASK_HISTORY_COPY.gone
                      : ASK_HISTORY_COPY.openFailed
                  }
                  onRetry={
                    openFailure.gone
                      ? undefined
                      : () => void opener.start(openFailure.id)
                  }
                  retryLabel={ASK_HISTORY_COPY.tryAgain}
                />
              ) : null}
              {days.length === 0 ? (
                <Group>
                  <EmptyLine>{ASK_HISTORY_COPY.noMatch}</EmptyLine>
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
                        editing === row.id ? (
                          <RenameRow
                            key={row.id}
                            row={row}
                            onSave={(title) => saveName(row, title)}
                            onCancel={() => setEditing(null)}
                          />
                        ) : (
                          <HistoryRow
                            key={row.id}
                            row={row}
                            opening={opening === row.id}
                            current={row.id === currentId}
                            onOpen={() => void opener.start(row.id)}
                            onRename={() => setEditing(row.id)}
                            onDelete={() => setDeleting(row)}
                          />
                        ),
                      )}
                    </Group>
                  </section>
                ))
              )}
              <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
                {ASK_HISTORY_COPY.kept}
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
        title={ASK_HISTORY_COPY.deleteTitle}
        line={deleting ? ASK_HISTORY_COPY.deleteBody(deleting.title) : null}
        actions={
          <>
            <Button
              size="small"
              onClick={() => setDeleting(null)}
              disabled={remove.isPending}
            >
              {ASK_HISTORY_COPY.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              pending={remove.isPending}
              onClick={confirmDelete}
            >
              {ASK_HISTORY_COPY.confirmDelete}
            </Button>
          </>
        }
      />
    </Pane>
  );
}

function HistoryRow({
  row,
  opening,
  current,
  onOpen,
  onRename,
  onDelete,
}: {
  row: AskConversationRow;
  opening: boolean;
  current: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const entries: MenuEntry[] = [
    {
      label: ASK_HISTORY_COPY.rename,
      icon: <S.edit aria-hidden="true" />,
      onSelect: onRename,
    },
    "separator",
    {
      label: ASK_HISTORY_COPY.delete,
      icon: <S.delete aria-hidden="true" />,
      onSelect: onDelete,
      danger: true,
    },
  ];
  return (
    <Row
      title={row.title}
      meta={askHistoryRowMeta(row)}
      onOpen={opening ? undefined : onOpen}
      current={current || opening}
      className={opening ? "fr:opacity-pressed" : undefined}
      trailing={
        <>
          {row.made.map((kind) => {
            const Icon = MADE_ICONS[kind];
            return (
              <span key={kind} className="fr:flex fr:text-text-muted">
                <Icon aria-hidden="true" className="fr:size-icon-small" />
                <span className="fr:sr-only">
                  {ASK_HISTORY_COPY.made[kind]}
                </span>
              </span>
            );
          })}
          <MoreMenu
            label={ASK_HISTORY_COPY.more(row.title)}
            entries={entries}
            size="small"
          />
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
}: {
  row: AskConversationRow;
  onSave: (title: string) => void;
  onCancel: () => void;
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
        aria-label={ASK_HISTORY_COPY.renameLabel}
        value={value}
        maxLength={ASK_HISTORY_RENAME_MAX_LENGTH}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
          }
        }}
      />
    </div>
  );
}
