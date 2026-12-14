import { useEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  useBookmarks,
  useChannelLinks,
  useChannels,
  useClearActivityLinkState,
  useMemberDisplayNames,
  useMemberThreads,
  useSetActivityLinkState,
  useUnbookmarkMessage,
  useViewerUserId,
} from "@repo/hooks";
import {
  linkListRows,
  savedListRows,
  threadListRows,
  threadPlaceOf,
  type ChatListTarget,
} from "@repo/hooks/chat-lists";
import { MORE_PANE_WORDS } from "@repo/validation";
import { channelPath, threadPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size } from "../theme";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * The member's own chat lists on the phone (#7871), web's `more-panes.tsx`
 * with the same words and rows (`@repo/hooks/chat-lists`): Saved and
 * Threads from chat home's ⋯ (Paul's pick, 12-14, option B), a channel's
 * Links from its details, each pushed over where it was opened.
 */

/** Where a row of Saved or Threads goes: its thread, or its message. */
export function chatListPath(target: ChatListTarget): string {
  return target.threadRootId
    ? threadPath(target.channelId, target.threadRootId)
    : channelPath(target.channelId, target.messageId);
}

/** A list's screen: its header, and its loading, failed and empty states. */
function ListScreen({
  title,
  backTo,
  loading,
  failed,
  error,
  retrying,
  onRetry,
  empty,
  isEmpty,
  children,
}: {
  title: string;
  backTo?: string;
  loading: string | null;
  failed: string | null;
  error?: unknown;
  retrying?: boolean;
  onRetry: () => void;
  empty: string;
  isEmpty: boolean;
  children: ReactNode;
}) {
  let body: ReactNode;
  if (failed) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={failed}
          error={error}
          retrying={retrying}
          onRetry={onRetry}
        />
      </View>
    );
  } else if (loading) {
    body = (
      <Skeleton label={loading}>
        <SkeletonRow width="long" />
        <SkeletonRow />
      </Skeleton>
    );
  } else if (isEmpty) {
    body = <EmptyLine line={empty} />;
  } else {
    body = <Group>{children}</Group>;
  }
  return (
    <Screen header={<Header lead="back" backTo={backTo} title={title} />}>
      {body}
    </Screen>
  );
}

/** Saved (#462): web's `SavedPane`. A row opens its message; its x unsaves it. */
export function SavedScreen() {
  const open = useShellNav();
  const saved = useBookmarks();
  const unsave = useUnbookmarkMessage();
  const { nameFor } = useMemberDisplayNames();
  const rows = savedListRows(
    Array.isArray(saved.data) ? saved.data : [],
    nameFor,
  );
  return (
    <ListScreen
      title={MORE_PANE_WORDS.saved}
      loading={saved.data ? null : MORE_PANE_WORDS.savedLoading}
      failed={saved.isError && !saved.data ? MORE_PANE_WORDS.savedFailed : null}
      error={saved.error}
      retrying={saved.isFetching}
      onRetry={() => void saved.refetch()}
      empty={MORE_PANE_WORDS.noSaved}
      isEmpty={rows.length === 0}
    >
      {rows.map((row) => (
        <Row
          key={row.key}
          emphasis={row.emphasis}
          title={row.title}
          meta={row.meta}
          onOpen={
            row.target ? () => open(chatListPath(row.target!)) : undefined
          }
          trailing={
            <IconButton
              size="base"
              symbol="close"
              label={MORE_PANE_WORDS.removeSaved}
              onPress={() => unsave.mutate(row.messageId)}
            />
          }
        />
      ))}
    </ListScreen>
  );
}

/** Threads (#4960): web's `ThreadsPane`, read again each time it opens. */
export function ThreadsScreen() {
  const open = useShellNav();
  const threads = useMemberThreads();
  const channels = useChannels();
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const { refetch } = threads;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  const placeOf = useMemo(
    () =>
      threadPlaceOf(
        Array.isArray(channels.data) ? channels.data : [],
        viewerId,
        byId,
      ),
    [channels.data, viewerId, byId],
  );
  const rows = threadListRows(threads.data ?? [], placeOf);
  return (
    <ListScreen
      title={MORE_PANE_WORDS.threads}
      loading={threads.data ? null : MORE_PANE_WORDS.threadsLoading}
      failed={
        threads.isError && !threads.data ? MORE_PANE_WORDS.threadsFailed : null
      }
      error={threads.error}
      retrying={threads.isFetching}
      onRetry={() => void threads.refetch()}
      empty={MORE_PANE_WORDS.noThreads}
      isEmpty={rows.length === 0}
    >
      {rows.map((row) => (
        <Row
          key={row.key}
          emphasis={row.emphasis}
          title={row.title}
          meta={row.meta}
          onOpen={
            row.target ? () => open(chatListPath(row.target!)) : undefined
          }
        />
      ))}
    </ListScreen>
  );
}

/**
 * A channel's Links (#5779, #5809): web's `LinksPane`. A row opens the form
 * in the in-app browser; its check marks it done for the member, or takes
 * the mark back.
 */
export function LinksScreen({
  channelId,
  backTo,
}: {
  channelId: string;
  backTo?: string;
}) {
  const links = useChannelLinks(channelId);
  const markDone = useSetActivityLinkState("done");
  const clear = useClearActivityLinkState();
  const rows = linkListRows(links.data ?? []);
  return (
    <ListScreen
      title={MORE_PANE_WORDS.links}
      backTo={backTo}
      loading={links.data ? null : MORE_PANE_WORDS.linksLoading}
      failed={links.isError && !links.data ? MORE_PANE_WORDS.linksFailed : null}
      error={links.error}
      retrying={links.isFetching}
      onRetry={() => void links.refetch()}
      empty={MORE_PANE_WORDS.noLinks}
      isEmpty={rows.length === 0}
    >
      {rows.map((row) => (
        <Row
          key={row.key}
          lead={<Symbol name="opens" size="small" tint={color.textMuted} />}
          emphasis={row.done ? "read" : "normal"}
          title={row.title}
          meta={row.meta}
          onOpen={() => void WebBrowser.openBrowserAsync(row.url)}
          trailing={
            <IconButton
              size="base"
              symbol="check"
              tone={row.done ? "on" : "plain"}
              label={MORE_PANE_WORDS.markDone}
              onPress={() =>
                row.done ? clear.mutate(row.id) : markDone.mutate(row.id)
              }
            />
          }
        />
      ))}
    </ListScreen>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
