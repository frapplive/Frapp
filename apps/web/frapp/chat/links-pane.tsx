"use client";

import type { ReactNode } from "react";
import {
  useChannelLinks,
  useClearActivityLinkState,
  useSetActivityLinkState,
} from "@repo/hooks";
import { linkListRows } from "@repo/hooks/chat-lists";
import { LINKS_PANE_WORDS } from "@repo/validation";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { IconButton } from "@repo/ui/web/icon-button";
import { cn } from "../ui/cn";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { useSidePaneEdge } from "./side-pane-frame";

/**
 * A channel's Links beside its conversation, from its details (#7590 part
 * 5). No board draws it, so it is the pane PinnedPane is (R6's side pane: a
 * compact header with its count, then the list), its rows the shared `Row`.
 * Saved and the All threads list that once sat beside it are gone (Paul,
 * 2026-12-17): threads sit under their channel in the rail.
 */

/** A pane's frame and its loading, failed and empty states. */
function ListPane({
  title,
  count,
  loading,
  failed,
  error,
  onRetry,
  isEmpty,
  children,
}: {
  title: string;
  count: number;
  loading: string | null;
  failed: string | null;
  error?: unknown;
  onRetry: () => void;
  isEmpty: boolean;
  children: ReactNode;
}) {
  const edgeClass = useSidePaneEdge();
  return (
    <Pane aria-label={title}>
      <PaneHeader
        compact
        title={title}
        // A count once there is something to count, as Pinned's.
        meta={count > 0 ? String(count) : undefined}
      />
      {failed ? (
        <div
          className={cn(
            "fr:flex fr:flex-1 fr:items-center fr:justify-center",
            edgeClass,
          )}
        >
          <ErrorCard title={failed} error={error} onRetry={onRetry} />
        </div>
      ) : loading ? (
        <Skeleton
          label={loading}
          className={cn("fr:flex-1 fr:pt-2", edgeClass)}
        >
          <SkeletonRow lead="none" width="long" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : (
        <div
          data-scroll-gutter
          className={cn(
            "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4",
            edgeClass,
          )}
        >
          {isEmpty ? <EmptyPlace place="links" /> : <Group>{children}</Group>}
        </div>
      )}
    </Pane>
  );
}

/**
 * A channel's Links (#5779, #5809): the sign-up links posted in it, newest
 * first, where Discord keeps a channel's links (`linkListRows`). A row
 * opens the form in a new tab, and its check marks it done for the member,
 * or takes the mark back; one they hid reads as done.
 */
export function LinksPane({ channelId }: { channelId: string }) {
  const links = useChannelLinks(channelId);
  const markDone = useSetActivityLinkState("done");
  const clear = useClearActivityLinkState();
  const rows = linkListRows(links.data ?? []);
  return (
    <ListPane
      title={LINKS_PANE_WORDS.links}
      count={rows.length}
      loading={links.data ? null : LINKS_PANE_WORDS.linksLoading}
      failed={
        links.isError && !links.data ? LINKS_PANE_WORDS.linksFailed : null
      }
      error={links.error}
      onRetry={() => void links.refetch()}
      isEmpty={rows.length === 0}
    >
      {rows.map((row) => (
        <Row
          key={row.key}
          lead={<Symbol name="opens" size="small" />}
          emphasis={row.done ? "read" : "normal"}
          title={row.title}
          meta={row.meta}
          onOpen={() => window.open(row.url, "_blank", "noopener")}
          trailing={
            <IconButton
              symbol="check"
              label={LINKS_PANE_WORDS.markDone}
              size="small"
              aria-pressed={row.done}
              onClick={() =>
                row.done ? clear.mutate(row.id) : markDone.mutate(row.id)
              }
            />
          }
        />
      ))}
    </ListPane>
  );
}
