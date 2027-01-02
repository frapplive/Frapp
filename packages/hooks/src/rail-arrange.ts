import { categoryIdFromSectionKey, categorySectionKey } from "@repo/validation";
import {
  moveChannelEntry,
  placeCategory,
  type ArrangeCategoryInput,
  type ArrangeEntry,
  type CategoryMove,
  type ChannelMove,
} from "./channel-arrange";

/**
 * Dragging a channel in web's chat rail (#7899 row 13): the rail draws the
 * chapter's order with the member's own view on top of it (Pinned first, a
 * folded category keeping only what's new, muted channels hidden), so a drop
 * there is read against the rows the rail drew, then saved against the whole
 * chapter order with the phone's Arrange channels arithmetic
 * (`moveChannelEntry`, `PUT /v1/channels/order`). A channel lands just above
 * the channel drawn under it in its new section, or at the end of that
 * section when none is, so rows the rail isn't showing keep their places. A
 * category's heading takes its channels with it among the other categories
 * (`placeCategory`), and one the rail isn't showing keeps its place too.
 */

/** One row of the rail as drawn, in order: a section's heading, or a channel. */
export type RailItem =
  | { kind: "heading"; sectionKey: string }
  | { kind: "channel"; id: string; sectionKey: string };

/**
 * The category a rail section stands for: `null` for the default
 * "Channels" group, `undefined` for one a channel can't be dropped into
 * (Pinned, System, Direct).
 */
function sectionCategory(sectionKey: string): string | null | undefined {
  if (sectionKey === "channels") return null;
  return categoryIdFromSectionKey(sectionKey) ?? undefined;
}

/** Whether a drawn channel row may be picked up: not in Pinned or System. */
export function railRowMovable(item: RailItem | undefined): boolean {
  return (
    item?.kind === "channel" && sectionCategory(item.sectionKey) !== undefined
  );
}

/** Whether a drawn heading is a category's, which moves among the others. */
export function railGroupMovable(item: RailItem | undefined): boolean {
  return item?.kind === "heading" && Boolean(sectionCategory(item.sectionKey));
}

/**
 * The category headed by the drawn row at `from`, put at `place` among the
 * category headings drawn, as `placeCategory`'s answer on the chapter's whole
 * order. `null` when it can't move there or is there already.
 */
export function railCategoryMove(
  items: readonly RailItem[],
  from: number,
  place: number,
  categories: readonly ArrangeCategoryInput[],
): CategoryMove | null {
  const idOf = (item: RailItem | undefined) =>
    railGroupMovable(item)
      ? categories.find(
          (each) => categorySectionKey(each.id) === item?.sectionKey,
        )?.id
      : undefined;
  const id = idOf(items[from]);
  if (id === undefined) return null;
  const drawn = items.flatMap((item) => idOf(item) ?? []);
  return placeCategory(categories, id, place, drawn);
}

/**
 * The drawn row at `from` dropped at `to` (its index once moved, as
 * `useDragList` reports a drop), as `moveChannelEntry`'s answer on the
 * chapter's whole order `entries` (`arrangeEntries`): the new order and the
 * one write that saves it. `null` when it can't move there (picked from
 * Pinned or System, dropped above every heading or into one of those) or
 * when nothing moves.
 */
export function railChannelMove(
  items: readonly RailItem[],
  from: number,
  to: number,
  entries: readonly ArrangeEntry[],
): ChannelMove | null {
  const held = items[from];
  if (!held || held.kind !== "channel" || !railRowMovable(held)) return null;
  if (from === to) return null;
  const drawn = items.filter((_, index) => index !== from);
  const at = Math.max(0, Math.min(drawn.length, to));
  drawn.splice(at, 0, held);

  // Its new section: the nearest heading above where it landed.
  let headingAt = at - 1;
  while (headingAt >= 0 && drawn[headingAt]!.kind !== "heading") headingAt -= 1;
  if (headingAt < 0) return null;
  const categoryId = sectionCategory(drawn[headingAt]!.sectionKey);
  if (categoryId === undefined) return null;

  const fullFrom = entries.findIndex(
    (entry) => entry.kind === "channel" && entry.id === held.id,
  );
  if (fullFrom < 0) return null;

  // The channel drawn under it in that section, when the order holds it.
  let anchor = -1;
  for (let i = at + 1; i < drawn.length; i += 1) {
    const item = drawn[i]!;
    if (item.kind === "heading") break;
    anchor = entries.findIndex(
      (entry) => entry.kind === "channel" && entry.id === item.id,
    );
    if (anchor >= 0) break;
  }
  if (anchor < 0) {
    // None: the end of its section in the whole order.
    const sectionAt = entries.findIndex(
      (entry) =>
        entry.kind === "heading" &&
        (entry.categoryId?.toLowerCase() ?? null) === categoryId,
    );
    if (sectionAt < 0) return null;
    anchor = entries.findIndex(
      (entry, index) => index > sectionAt && entry.kind === "heading",
    );
    if (anchor < 0) anchor = entries.length;
  }
  const target = anchor > fullFrom ? anchor - 1 : anchor;
  return moveChannelEntry(entries, fullFrom, target);
}
