import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  useChannelLinks,
  useClearActivityLinkState,
  useSetActivityLinkState,
} from "@repo/hooks";
import { linkListRows } from "@repo/hooks/chat-lists";
import { LINKS_PANE_WORDS } from "@repo/validation";
import { color, size } from "../theme";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * A channel's Links on the phone (#7871), web's `links-pane.tsx` with the
 * same words and rows (`@repo/hooks/chat-lists`), pushed over the channel's
 * details. Saved and the Threads list that sat beside it are gone (Paul,
 * 2026-12-17): threads sit under their channel on chat home.
 */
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
    <Screen
      refreshable
      header={<Header lead="back" backTo={backTo} title={title} />}
    >
      {body}
    </Screen>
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
      title={LINKS_PANE_WORDS.links}
      backTo={backTo}
      loading={links.data ? null : LINKS_PANE_WORDS.linksLoading}
      failed={
        links.isError && !links.data ? LINKS_PANE_WORDS.linksFailed : null
      }
      error={links.error}
      retrying={links.isFetching}
      onRetry={() => void links.refetch()}
      empty={LINKS_PANE_WORDS.noLinks}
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
              size="small"
              symbol="check"
              tone={row.done ? "on" : "plain"}
              label={LINKS_PANE_WORDS.markDone}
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
