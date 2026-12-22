import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  askHistoryRowMeta,
  groupAskHistory,
  useAsk,
  useAskConversations,
  useDeleteAskConversation,
  useOpenAskConversation,
  useRenameAskConversation,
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
import { SHELL_PATHS } from "../shell/places";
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
import { useAskAccess } from "./ask-access";

/** The symbol each kind of thing a chat made shows on its row (R11History). */
const MADE_SYMBOL: Record<AskHistoryMade, SymbolName> = {
  event: "event",
  task: "task",
  points: "gavePoints",
};

/**
 * Ask's History on the phone (#7369; R11Phones frames 3 and 4, R15Ask's
 * empty History and delete confirm), pushed over Ask by its header's
 * History button. Web's History mirrored, in its words and order.
 *
 * The member's kept chats, grouped by the day each was last opened, newest
 * first. A press opens the chat on Ask to carry on in it; a press and hold
 * opens a short sheet headed by the chat, with Rename and then Delete
 * conversation last. Past {@link ASK_HISTORY_SEARCH_FROM} chats a search
 * field stands above the list. The compose button starts a new conversation
 * and goes back to Ask.
 */
export function AskHistoryScreen() {
  const router = useRouter();
  const access = useAskAccess();
  const { open, reset, conversationId } = useAsk();
  const list = useAskConversations({ enabled: access === "yes" });
  const rows = list.data;
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<AskConversationRow | null>(null);
  const [deleting, setDeleting] = useState<AskConversationRow | null>(null);
  // Leaving the screen (Back, compose) unmounts it, which drops a read in
  // flight, so a late answer never opens over where the member went.
  const opener = useOpenAskConversation((chat) => {
    open(chat);
    back();
  });
  const failure = opener.failure;
  // A chat deleted on another device says so once, and leaves the list.
  useEffect(() => {
    if (!failure?.gone) return;
    errorToast({ line: ASK_HISTORY_COPY.gone });
    opener.clearFailure();
  }, [failure, opener]);

  // A member without Frapp Intelligence has no History: Ask says what they
  // can do instead.
  useEffect(() => {
    if (access === "no") router.replace(SHELL_PATHS.ask);
  }, [access, router]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace(SHELL_PATHS.ask);
  }

  const searching = (rows?.length ?? 0) > ASK_HISTORY_SEARCH_FROM;
  const shown = useMemo(
    () => (rows ? filterAskHistory(rows, searching ? query : "") : []),
    [rows, searching, query],
  );
  const days = useMemo(() => groupAskHistory(shown, new Date()), [shown]);

  const menuFor = (row: AskConversationRow): MenuEntry[] => [
    {
      label: ASK_HISTORY_COPY.rename,
      icon: "edit",
      onSelect: () => setRenaming(row),
    },
    {
      label: ASK_HISTORY_COPY.delete,
      icon: "delete",
      danger: true,
      onSelect: () => setDeleting(row),
    },
  ];

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={ASK_COPY.name}
          title={ASK_HISTORY_COPY.title}
          action={
            <IconButton
              symbol="compose"
              label={ASK_COPY.new_conversation}
              surface="glass"
              onPress={() => {
                opener.cancel();
                reset();
                back();
              }}
            />
          }
        />
      }
    >
      {failure && !failure.gone ? (
        <View style={styles.notice}>
          <ErrorCard
            title={ASK_HISTORY_COPY.openFailed}
            retryLabel={ASK_HISTORY_COPY.tryAgain}
            onRetry={() => void opener.start(failure.id)}
          />
        </View>
      ) : null}
      {rows === undefined ? (
        list.isError ? (
          <ErrorCard
            title={ASK_HISTORY_COPY.loadFailed}
            error={list.error}
            retryLabel={ASK_HISTORY_COPY.tryAgain}
            retrying={list.isFetching}
            onRetry={() => void list.refetch()}
          />
        ) : (
          <Skeleton label={ASK_HISTORY_COPY.title}>
            <SkeletonRow lead="none" size="large" width="long" />
            <SkeletonRow lead="none" size="large" width="medium" />
            <SkeletonRow lead="none" size="large" width="long" />
          </Skeleton>
        )
      ) : rows.length === 0 ? (
        <View style={styles.nothing}>
          <Text style={styles.nothingTitle}>{ASK_HISTORY_COPY.empty}</Text>
          <Text style={styles.kept}>{ASK_HISTORY_COPY.kept}</Text>
        </View>
      ) : (
        <View style={styles.groups}>
          {searching ? (
            <View style={styles.search}>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={ASK_HISTORY_COPY.search}
              />
            </View>
          ) : null}
          {days.length === 0 ? (
            <EmptyLine line={ASK_HISTORY_COPY.noMatch} />
          ) : (
            days.map((day) => (
              <View key={day.key}>
                <SectionHeader title={day.label} />
                <Group>
                  {day.rows.map((row) => (
                    <HistoryRow
                      key={row.id}
                      row={row}
                      opening={opener.opening === row.id}
                      onOpen={() => void opener.start(row.id)}
                      menu={menuFor(row)}
                    />
                  ))}
                </Group>
              </View>
            ))
          )}
          <Text style={styles.kept}>{ASK_HISTORY_COPY.kept}</Text>
        </View>
      )}
      {renaming ? (
        <RenameDialog row={renaming} onClose={() => setRenaming(null)} />
      ) : null}
      {deleting ? (
        <DeleteDialog
          row={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(id) => {
            // The chat on Ask's page is gone with it: Ask starts over.
            if (conversationId === id) reset();
          }}
        />
      ) : null}
    </Screen>
  );
}

/**
 * One chat: its name on one line, when it was last opened and how many
 * questions it holds, and a small symbol for each kind of thing it made.
 */
function HistoryRow({
  row,
  opening,
  onOpen,
  menu,
}: {
  row: AskConversationRow;
  /** Its chat is being read to open. */
  opening: boolean;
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
        ...made.map((kind) => ASK_HISTORY_COPY.made[kind]),
      ].join(", ")}
      current={opening}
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

/** Renames a chat: its name, up to 80 characters, then Save. */
function RenameDialog({
  row,
  onClose,
}: {
  row: AskConversationRow;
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
      title={ASK_HISTORY_COPY.rename}
      actions={
        <>
          <Button
            size="base"
            label={ASK_HISTORY_COPY.cancel}
            onPress={onClose}
          />
          <Button
            size="base"
            variant="main"
            label={ASK_HISTORY_COPY.save}
            pending={rename.isPending}
            onPress={save}
          />
        </>
      }
    >
      <Field
        label={ASK_HISTORY_COPY.renameLabel}
        error={failed ? ASK_HISTORY_COPY.renameFailed : null}
      >
        <TextField
          size="base"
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

/** Asks before a chat leaves History: what Frapp made for the member stays. */
function DeleteDialog({
  row,
  onClose,
  onDeleted,
}: {
  row: AskConversationRow;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const remove = useDeleteAskConversation();
  return (
    <Dialog
      open
      onClose={onClose}
      title={ASK_HISTORY_COPY.deleteTitle}
      line={ASK_HISTORY_COPY.deleteBody(row.title)}
      actions={
        <>
          <Button
            size="base"
            label={ASK_HISTORY_COPY.cancel}
            onPress={onClose}
          />
          <Button
            size="base"
            variant="danger"
            label={ASK_HISTORY_COPY.confirmDelete}
            pending={remove.isPending}
            onPress={() =>
              remove.mutate(row.id, {
                onSuccess: () => {
                  onDeleted(row.id);
                  onClose();
                },
                onError: (error) => {
                  onClose();
                  errorToast({
                    line: failureLine(error, ASK_HISTORY_COPY.deleteFailed),
                    track: "ask-history-screen: delete failed",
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
  notice: { paddingBottom: space[4] },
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
