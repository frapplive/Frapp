import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  askHistoryRowMeta,
  groupAskHistory,
  useAskThreadRows,
  useAskThreads,
  useDeleteAskConversation,
  useRenameAskConversation,
  type AskThreadRow,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_THREADS_COPY,
  ASK_HISTORY_RENAME_MAX_LENGTH,
  ASK_THREADS_SEARCH_FROM,
  filterAskHistory,
  type AskHistoryMade,
} from "@repo/validation";
import { TABS, askThreadPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, SearchField, TextField } from "../ui/field";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { useMayAsk } from "./ask-access";

/** A thread the server keeps: what Rename and Delete act on. */
type SavedThread = { id: string; title: string };

/** The symbol each kind of thing a thread made shows on its row (R11History). */
const MADE_SYMBOL: Record<AskHistoryMade, SymbolName> = {
  event: "event",
  task: "task",
  points: "gavePoints",
};

/**
 * Every thread the member has with Frapp Intelligence, on the phone (#7369,
 * #8548; R11Phones frames 3 and 4, R15Ask's empty list and delete confirm),
 * pushed over one of them (`showing`) by its header's button. Web's list
 * mirrored, in its words and order.
 *
 * Grouped by the day each was last asked in, newest first: opening one moves
 * nothing. A press opens it; a press and hold, or its ⋯, opens a short sheet
 * headed by it, with Rename and then Delete last. Past
 * {@link ASK_THREADS_SEARCH_FROM} threads a search field stands above the
 * list.
 */
export function AskThreadsScreen({ showing }: { showing: string | null }) {
  const router = useRouter();
  const access = useMayAsk();
  const { startThread, openThread } = useAskThreads();
  const list = useAskThreadRows({ enabled: access === "yes" });
  const { rows } = list;
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<SavedThread | null>(null);
  const [deleting, setDeleting] = useState<SavedThread | null>(null);

  // A member without Frapp Intelligence has no threads, and no screen of it.
  useFocusEffect(
    useCallback(() => {
      if (access === "no") router.dismissTo(TABS.chat.path);
    }, [access, router]),
  );

  // Down to the thread's screen, on the thread picked: back from it goes to
  // where Frapp Intelligence was opened, not through the ones looked at.
  const show = (key: string) => router.dismissTo(askThreadPath(key));
  const open = (row: AskThreadRow) => {
    // The one under this list is as they left it: opening it would read it
    // again over what is there.
    if (row.key !== showing) openThread(row);
    show(row.key);
  };

  const searching = rows.length > ASK_THREADS_SEARCH_FROM;
  const shown = useMemo(
    () => filterAskHistory(rows, searching ? query : ""),
    [rows, searching, query],
  );
  const days = useMemo(() => groupAskHistory(shown, new Date()), [shown]);

  // The server renames and deletes, so a thread it hasn't kept has neither.
  const menuFor = (row: AskThreadRow): MenuEntry[] => {
    const { conversationId: id, title } = row;
    if (id === null) return [];
    return [
      {
        label: ASK_THREADS_COPY.rename,
        icon: "edit",
        onSelect: () => setRenaming({ id, title }),
      },
      {
        label: ASK_THREADS_COPY.delete,
        icon: "delete",
        danger: true,
        onSelect: () => setDeleting({ id, title }),
      },
    ];
  };

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={ASK_COPY.name}
          title={ASK_THREADS_COPY.title}
          action={
            <IconButton
              symbol="compose"
              label={ASK_COPY.new_thread}
              track="New thread"
              surface="glass"
              onPress={() => show(startThread())}
            />
          }
        />
      }
    >
      {rows.length === 0 && list.isPending ? (
        <Skeleton label={ASK_THREADS_COPY.title}>
          <SkeletonRow lead="none" size="large" width="long" />
          <SkeletonRow lead="none" size="large" width="medium" />
          <SkeletonRow lead="none" size="large" width="long" />
        </Skeleton>
      ) : rows.length === 0 && list.isError ? (
        <ErrorCard
          title={ASK_THREADS_COPY.loadFailed}
          error={list.error}
          retryLabel={ASK_THREADS_COPY.tryAgain}
          retrying={list.isFetching}
          onRetry={list.refetch}
        />
      ) : rows.length === 0 ? (
        <View style={styles.nothing}>
          <Text style={styles.nothingTitle}>{ASK_THREADS_COPY.empty}</Text>
          <Text style={styles.kept}>{ASK_THREADS_COPY.kept}</Text>
        </View>
      ) : (
        <View style={styles.groups}>
          {searching ? (
            <View style={styles.search}>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={ASK_THREADS_COPY.search}
              />
            </View>
          ) : null}
          {days.length === 0 ? (
            <EmptyLine line={ASK_THREADS_COPY.noMatch} />
          ) : (
            days.map((day) => (
              <View key={day.key}>
                <SectionHeader title={day.label} />
                <Group>
                  {day.rows.map((row) => (
                    <ThreadListRow
                      key={row.key}
                      row={row}
                      onOpen={() => open(row)}
                      menu={menuFor(row)}
                    />
                  ))}
                </Group>
              </View>
            ))
          )}
          <Text style={styles.kept}>{ASK_THREADS_COPY.kept}</Text>
        </View>
      )}
      {renaming ? (
        <RenameDialog row={renaming} onClose={() => setRenaming(null)} />
      ) : null}
      {deleting ? (
        <DeleteDialog row={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </Screen>
  );
}

/**
 * One thread: its name on one line, when it was last asked in and how many
 * questions it holds, and a small symbol for each kind of thing it made.
 */
function ThreadListRow({
  row,
  onOpen,
  menu,
}: {
  row: AskThreadRow;
  onOpen: () => void;
  menu: readonly MenuEntry[];
}) {
  const meta = askHistoryRowMeta(row);
  // Already in the shared order: the server sends them so.
  const made = row.made;
  return (
    <Row
      title={row.title}
      meta={meta}
      label={[
        row.title,
        meta,
        ...made.map((kind) => ASK_THREADS_COPY.made[kind]),
      ].join(", ")}
      track="All threads row"
      onOpen={onOpen}
      menu={menu}
      menuAs="sheet"
      more
      trailing={
        made.length > 0 ? (
          <View style={styles.made}>
            {made.map((kind) => (
              <Symbol
                key={kind}
                name={MADE_SYMBOL[kind]}
                size="small"
                tint={color.textMuted}
              />
            ))}
          </View>
        ) : undefined
      }
    />
  );
}

/** Renames a thread: its name, up to 80 characters, then Save. */
function RenameDialog({
  row,
  onClose,
}: {
  row: SavedThread;
  onClose: () => void;
}) {
  const rename = useRenameAskConversation();
  const [draft, setDraft] = useState(row.title);
  const [failed, setFailed] = useState(false);
  const save = () => {
    const title = draft.trim();
    if (!title || rename.isPending) return;
    if (title === row.title) {
      onClose();
      return;
    }
    setFailed(false);
    rename.mutate(
      { id: row.id, title },
      { onSuccess: onClose, onError: () => setFailed(true) },
    );
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={ASK_THREADS_COPY.rename}
      actions={
        <>
          <Button label={ASK_THREADS_COPY.cancel} onPress={onClose} />
          <Button
            variant="main"
            label={ASK_THREADS_COPY.save}
            pending={rename.isPending}
            onPress={save}
          />
        </>
      }
    >
      <Field
        label={ASK_THREADS_COPY.renameLabel}
        error={failed ? ASK_THREADS_COPY.renameFailed : null}
      >
        <TextField
          value={draft}
          maxLength={ASK_HISTORY_RENAME_MAX_LENGTH}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={save}
          onChangeText={setDraft}
        />
      </Field>
    </Dialog>
  );
}

/** Asks before a thread is deleted: what Frapp made for the member stays. */
function DeleteDialog({
  row,
  onClose,
}: {
  row: SavedThread;
  onClose: () => void;
}) {
  const remove = useDeleteAskConversation();
  return (
    <Dialog
      open
      onClose={onClose}
      title={ASK_THREADS_COPY.deleteTitle}
      line={ASK_THREADS_COPY.deleteBody(row.title)}
      actions={
        <>
          <Button label={ASK_THREADS_COPY.cancel} onPress={onClose} />
          <Button
            variant="danger"
            label={ASK_THREADS_COPY.confirmDelete}
            pending={remove.isPending}
            onPress={() =>
              remove.mutate(row.id, {
                onSuccess: onClose,
                onError: (error) => {
                  onClose();
                  errorToast({
                    line: failureLine(error, ASK_THREADS_COPY.deleteFailed),
                    track: "ask-threads-screen: delete failed",
                  });
                },
              })
            }
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4], paddingBottom: space[6] },
  search: { paddingHorizontal: size.screenInset },
  made: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  nothing: {
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[8],
  },
  nothingTitle: { ...text("body", "semibold"), color: color.text },
  kept: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
    paddingHorizontal: size.screenInset,
  },
});
