import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  ARRANGE_CHANNELS_WORDS as WORDS,
  arrangeEntries,
  categoryMovedAnnouncement,
  moveChannelEntry,
  movedAnnouncement,
  placeCategory,
  useArrangeChannels,
  useCategories,
  useChannels,
  useMyPermissions,
  type ArrangeEntry,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { selectCategories, selectChannels } from "@/lib/chat/channel-list";
import { useConnection } from "@/lib/connection/use-connection";
import { size } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { Sortable, type SortableRow } from "@repo/ui/phone/sortable";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { errorToast, toast } from "@repo/ui/phone/toast";

/**
 * Arrange channels on the phone, in the new tree (cutover 3H step 4, #7696;
 * the sheet's P3HPhoneArrange, which Paul said yes to as drawn on
 * 2026-12-11). The chapter's channels under their headings, one list on the
 * kit's `Sortable`, as the Directory's order view draws its classes
 * (`../directory/order-view.tsx`): each channel and each category heading
 * has the three-line handle at its end. A channel dropped under another
 * heading moves into that category; a heading dragged takes its channels
 * along, folded under it while it is held, and the other groups stay as they
 * are (Paul, 2027-01-01). Every drop saves at once, so there is no Save, and
 * its toast offers Undo (`useArrangeChannels`, as web's sidebar).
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
      <ErrorCard
        title={WORDS.loadFailed}
        error={mine.error}
        retrying={mine.isFetching}
        onRetry={() => void mine.refetch()}
      />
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
  const arrange = useArrangeChannels({ toast, errorToast });
  const { isOffline } = useConnection();

  const channels = useMemo(
    () => selectChannels(channelsQuery.data),
    [channelsQuery.data],
  );
  const categories = useMemo(
    () => selectCategories(categoriesQuery.data),
    [categoriesQuery.data],
  );
  const entries = useMemo(
    () => arrangeEntries(channels, categories),
    [channels, categories],
  );
  const placeOf = (entry: ArrangeEntry) =>
    categories.findIndex((category) => category.id === entry.categoryId);

  // Each move answers where it landed, in the screen's own words ("general
  // moved to 2 of 3 in Committees"), for a drop and a step alike.
  const moveChannel = (from: number, to: number): string | false => {
    const moved = moveChannelEntry(entries, from, to);
    if (!moved) return false;
    void arrange.moveChannel(entries, moved);
    return movedAnnouncement(moved);
  };
  const moveGroup = (from: number, place: number): string | false => {
    const id = entries[from]?.categoryId;
    const moved = id ? placeCategory(categories, id, place) : null;
    if (!moved) return false;
    void arrange.moveCategory(categories, moved);
    return categoryMovedAnnouncement(moved);
  };
  // A screen reader's Move up and Move down: a channel one row (into the
  // next heading at a section's edge), a category one place.
  const onStep = (index: number, direction: "up" | "down"): string | null => {
    const entry = entries[index];
    if (!entry) return null;
    const by = direction === "up" ? -1 : 1;
    return (
      (entry.kind === "channel"
        ? moveChannel(index, index + by)
        : moveGroup(index, placeOf(entry) + by)) || null
    );
  };

  if (channelsQuery.data === undefined || categoriesQuery.data === undefined) {
    const failed = channelsQuery.isError
      ? channelsQuery
      : categoriesQuery.isError
        ? categoriesQuery
        : null;
    if (!failed) return null;
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={failed.error}
        retrying={failed.isFetching}
        onRetry={() => void failed.refetch()}
      />
    );
  }

  // Only the moves `onStep` makes are offered: a channel never goes above
  // the first heading, and a category moves among the categories.
  const rows: SortableRow[] = entries.map((entry, index) => {
    if (entry.kind === "heading") {
      const place = placeOf(entry);
      return {
        key: entry.key,
        label: entry.label,
        title: entry.label,
        heading: true,
        // The default group always heads the list, and a category alone has
        // nothing to move among.
        fixed: place < 0 || categories.length < 2,
        steps: { up: place > 0, down: place < categories.length - 1 },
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
        waiting={arrange.waiting}
        onMove={moveChannel}
        onMoveGroup={moveGroup}
        onStep={onStep}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: size.screenInset },
});
