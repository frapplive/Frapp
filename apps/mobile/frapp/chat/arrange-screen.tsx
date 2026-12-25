import { failureLine } from "@repo/hooks/error-copy";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ARRANGE_CHANNELS_WORDS as WORDS,
  arrangeEntries,
  categoryDropOrder,
  categoryMovedAnnouncement,
  moveCategory,
  moveChannelEntry,
  movedAnnouncement,
  useCategories,
  useChannels,
  useMyPermissions,
  useReorderCategories,
  useReorderChannels,
  type ArrangeEntry,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { selectCategories, selectChannels } from "@/lib/chat/channel-list";
import { useConnection } from "@/lib/connection/use-connection";
import { size } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { Sortable, type SortableRow } from "../ui/sortable";
import { EmptyLine, ErrorCard } from "../ui/states";
import { errorToast } from "../ui/toast";

/**
 * Arrange channels on the phone, in the new tree (cutover 3H step 4, #7696;
 * the sheet's P3HPhoneArrange, which Paul said yes to as drawn on
 * 2026-12-11). The chapter's channels under their headings, one list on the
 * kit's `Sortable`, as the Directory's order view draws its classes
 * (`../directory/order-view.tsx`): each channel and each category heading
 * has the three-line handle at its end. A channel dropped under another
 * heading moves into that category; a heading dragged among the others
 * moves the category, and its channels follow it. Every drop saves at once
 * (`PUT /v1/channels/order`, `PUT /v1/channels/categories/order`), so there
 * is no Save. Both hooks write the new order at once and put it back if the
 * server refuses, and a refusal says so in a toast.
 *
 * A screen reader moves a row with Move up and Move down; a channel moves one
 * row, a category one place among the categories. The default "Channels"
 * group always heads the list and never moves. The rows hold still while
 * offline or while a save is out.
 *
 * Opened from the channel list's filter menu and from Settings › Chat ›
 * Channels, for an officer with `channels:manage`; anyone else who reaches
 * the address reads why they can't arrange. No subtitle: Paul kept "Everyone
 * in the chapter sees this order" off (2026-12-11).
 */
export function ArrangeChannelsScreen() {
  const mine = useMyPermissions();
  const permissions = Array.isArray(mine.data?.permissions)
    ? mine.data.permissions
    : null;
  const allowed = permissions !== null && can("channels:manage", permissions);

  let body;
  if (permissions === null) {
    // Nothing while the permissions are read; a failed read can be retried.
    body = mine.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.loadFailed}
          error={mine.error}
          retrying={mine.isFetching}
          onRetry={() => void mine.refetch()}
        />
      </View>
    ) : null;
  } else if (!allowed) {
    body = <EmptyLine line={WORDS.cantArrange} />;
  } else {
    body = <ArrangeList />;
  }
  return (
    <Screen
      header={
        // Opened from Chat or from Settings, so back names neither.
        <Header title={WORDS.title} picture="keyRack" />
      }
    >
      {body}
    </Screen>
  );
}

function ArrangeList() {
  const channelsQuery = useChannels();
  const categoriesQuery = useCategories();
  const reorder = useReorderChannels();
  const reorderCategories = useReorderCategories();
  const { isOffline } = useConnection();
  // A drop shows at once; the save's own write (or a refetch) replaces it.
  const [pending, setPending] = useState<ArrangeEntry[] | null>(null);

  const channels = useMemo(
    () => selectChannels(channelsQuery.data),
    [channelsQuery.data],
  );
  const categories = useMemo(
    () => selectCategories(categoriesQuery.data),
    [categoriesQuery.data],
  );
  const drawn = useMemo(
    () => arrangeEntries(channels, categories),
    [channels, categories],
  );
  const entries = pending ?? drawn;
  const categoryIds = categories.map((category) => category.id);

  // Each save answers where the row landed, in the screen's own words
  // ("general moved to 2 of 3 in Committees"), for a drop and a step alike.
  const saveChannels = (from: number, to: number): string | null => {
    const held = entries[from];
    const moved = moveChannelEntry(entries, from, to);
    if (!held || !moved) return null;
    setPending(moved.entries);
    reorder
      .mutateAsync(moved.write)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.saveFailed),
          track: "arrange-screen: save failed",
        }),
      )
      .finally(() => setPending(null));
    return movedAnnouncement(
      moved.entries,
      moved.entries.findIndex((each) => each.key === held.key),
    );
  };

  const saveCategories = (
    next: string[],
    held: { categoryId: string; label: string },
  ): string => {
    const byId = new Map(categories.map((category) => [category.id, category]));
    setPending(
      arrangeEntries(
        channels,
        next.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
      ),
    );
    reorderCategories
      .mutateAsync(next)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.categoryFailed),
          track: "arrange-screen: category failed",
        }),
      )
      .finally(() => setPending(null));
    return categoryMovedAnnouncement(next, held.label, held.categoryId);
  };

  const onMove = (from: number, to: number): string | undefined => {
    const entry = entries[from];
    if (!entry) return undefined;
    if (entry.kind === "channel") return saveChannels(from, to) ?? undefined;
    const next = categoryDropOrder(entries, from, to);
    if (!next || entry.categoryId === null) return undefined;
    return saveCategories(next, {
      categoryId: entry.categoryId,
      label: entry.label,
    });
  };

  // A screen reader's Move up and Move down: a channel one row (into the
  // next heading at a section's edge), a category one place.
  const onStep = (index: number, direction: "up" | "down"): string | null => {
    const entry = entries[index];
    if (!entry) return null;
    const by = direction === "up" ? -1 : 1;
    if (entry.kind === "channel") return saveChannels(index, index + by);
    if (entry.categoryId === null) return null;
    const next = moveCategory(categoryIds, entry.categoryId, by);
    if (!next) return null;
    return saveCategories(next, {
      categoryId: entry.categoryId,
      label: entry.label,
    });
  };

  if (channelsQuery.data === undefined || categoriesQuery.data === undefined) {
    const failed = channelsQuery.isError
      ? channelsQuery
      : categoriesQuery.isError
        ? categoriesQuery
        : null;
    if (!failed) return null;
    return (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.loadFailed}
          error={failed.error}
          retrying={failed.isFetching}
          onRetry={() => void failed.refetch()}
        />
      </View>
    );
  }

  // Only the moves `onStep` makes are offered: a channel never goes above
  // the first heading, and a category moves among the categories.
  const rows: SortableRow[] = entries.map((entry, index) => {
    if (entry.kind === "heading") {
      const place =
        entry.categoryId === null ? -1 : categoryIds.indexOf(entry.categoryId);
      return {
        key: entry.key,
        label: entry.label,
        title: entry.label,
        heading: true,
        // The default group always heads the list.
        fixed: entry.categoryId === null,
        steps: {
          up: place > 0,
          down: place >= 0 && place < categoryIds.length - 1,
        },
      };
    }
    return {
      key: entry.key,
      steps: { up: index > 1, down: index < entries.length - 1 },
      label: entry.isPrivate ? WORDS.privateChannel(entry.name) : entry.name,
      title: entry.name,
      lead: (
        <Face name={entry.name} shape="thing" symbol="channel" size="small" />
      ),
    };
  });

  return (
    <View style={styles.body}>
      <Sortable
        label={WORDS.list}
        rows={rows}
        grip="handle"
        movable={!isOffline}
        waiting={reorder.isPending || reorderCategories.isPending}
        onMove={onMove}
        onStep={onStep}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: size.screenInset },
  inset: { paddingHorizontal: size.screenInset },
});
