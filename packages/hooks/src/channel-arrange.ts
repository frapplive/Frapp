import { FRATERNAL_ORDER_WORDS, isDirectChannel } from "@repo/validation";
import { ARRANGE_CHANNELS_LABEL } from "./channel-row-actions";
import { isSystemChannel } from "./channel-start";
import { compareChannelOrder } from "./channel-sidebar";

/** A channel, as far as Arrange channels reads it. */
export interface ArrangeChannelInput {
  id: string;
  name: string;
  type: string;
  category_id: string | null;
  display_order?: number | null;
}

/** A category, in the server's order (`GET /v1/channels/categories/list`). */
export interface ArrangeCategoryInput {
  id: string;
  name: string;
}

/**
 * The Arrange channels list (#3838; the new tree's screen, #7696, reads it
 * too): the chapter's order on the phone, as one
 * flat list of headings and rows, so a drag is a move from one index to
 * another. The default group (anything with no category) heads it, then each
 * category in the server's order, empty ones included so a row can be dropped
 * into one. DMs and the audit log are never in the chapter's order, as on
 * web's rail (`spec/behavior/chat/README.md` § Sidebar arrangement, "Chapter
 * order"), so they aren't here.
 */
export type ArrangeEntry =
  | {
      kind: "heading";
      key: string;
      categoryId: string | null;
      label: string;
    }
  | {
      kind: "channel";
      key: string;
      id: string;
      name: string;
      /**
       * The channel's own category. One the categories don't have (theirs is
       * the older copy) draws the channel in the default group.
       */
      categoryId: string | null;
      isPrivate: boolean;
    };

/** The default group's heading, as Chat home names it. */
const DEFAULT_GROUP_LABEL = "Channels";

export function arrangeEntries(
  channels: readonly ArrangeChannelInput[],
  categories: readonly ArrangeCategoryInput[],
): ArrangeEntry[] {
  const known = new Set(categories.map((category) => category.id));
  const byName = compareChannelOrder<ArrangeChannelInput>((c) => c.name);
  const ordered = channels
    .filter((c) => !isDirectChannel(c) && !isSystemChannel(c))
    .slice()
    .sort(byName);
  const rowsFor = (categoryId: string | null): ArrangeEntry[] =>
    ordered
      .filter((c) =>
        categoryId === null
          ? c.category_id === null || !known.has(c.category_id)
          : c.category_id === categoryId,
      )
      .map((c) => ({
        kind: "channel" as const,
        key: `channel:${c.id}`,
        id: c.id,
        name: c.name,
        categoryId: c.category_id,
        isPrivate: c.type === "PRIVATE",
      }));
  return [
    {
      kind: "heading",
      key: "channels",
      categoryId: null,
      label: DEFAULT_GROUP_LABEL,
    },
    ...rowsFor(null),
    ...categories.flatMap((category): ArrangeEntry[] => [
      {
        kind: "heading",
        key: `category:${category.id}`,
        categoryId: category.id,
        label: category.name,
      },
      ...rowsFor(category.id),
    ]),
  ];
}

/** Where a held row from `from` lands for a drag of `rows` rows: never above the first heading. */
function dropIndex(from: number, rows: number, count: number): number {
  return Math.max(1, Math.min(count - 1, from + rows));
}

/** A channel moved: the new list, where it is in it, and the write that saves it. */
export interface ChannelMove {
  entries: ArrangeEntry[];
  at: number;
  write: { category_id: string | null; channel_ids: string[] };
}

/**
 * Moves the row at `from` to `to` and returns the new list and the one write
 * that saves it: the whole section it landed in, top to bottom, which also
 * moves it there from another section (`PUT /v1/channels/order` files every
 * listed channel under that category). `null` when nothing moved.
 *
 * A channel only drawn in the default group, its own category not in the list
 * yet, is never saved as in no category: that would take it out of its
 * category for the whole chapter.
 */
export function moveChannelEntry(
  entries: readonly ArrangeEntry[],
  from: number,
  to: number,
): ChannelMove | null {
  const held = entries[from];
  if (!held || held.kind !== "channel") return null;
  const target = dropIndex(from, to - from, entries.length);
  if (target === from) return null;
  const next = entries.slice();
  next.splice(from, 1);
  next.splice(target, 0, held);
  // The section is the nearest heading above where it landed.
  let headingAt = target;
  while (headingAt > 0 && next[headingAt]!.kind !== "heading") headingAt -= 1;
  const heading = next[headingAt]!;
  if (heading.kind !== "heading") return null;
  const categoryId = heading.categoryId;
  const categoryMissing = !entries.some(
    (entry) => entry.kind === "heading" && entry.categoryId === held.categoryId,
  );
  if (categoryId === null && categoryMissing) return null;
  const ids: string[] = [];
  for (let i = headingAt + 1; i < next.length; i += 1) {
    const entry = next[i]!;
    if (entry.kind === "heading") break;
    if (i === target || entry.categoryId === categoryId) ids.push(entry.id);
  }
  next[target] = { ...held, categoryId };
  return {
    entries: next,
    at: target,
    write: { category_id: categoryId, channel_ids: ids },
  };
}

/** Where a channel was before it moved, and the channels that came after it there. */
export interface ChannelPlace {
  id: string;
  categoryId: string | null;
  after: string[];
}

/** Where a channel is now, for an Undo to put it back (`putChannelBack`). */
export function channelPlace(
  entries: readonly ArrangeEntry[],
  id: string,
): ChannelPlace | null {
  const held = entries.find(
    (entry) => entry.kind === "channel" && entry.id === id,
  );
  if (held?.kind !== "channel") return null;
  const section = channelsIn(entries, held.categoryId);
  return {
    id,
    categoryId: held.categoryId,
    after: section.slice(section.indexOf(id) + 1),
  };
}

/**
 * The write that puts a moved channel back where it was, in the order as it
 * is now: before the first channel that came after it and is still in that
 * category, or last. Nobody else's move since is undone with it. `null` once
 * the channel or its old category is gone.
 */
export function putChannelBack(
  entries: readonly ArrangeEntry[],
  { id, categoryId, after }: ChannelPlace,
): ChannelMove["write"] | null {
  const there =
    channelPlace(entries, id) !== null &&
    entries.some(
      (entry) => entry.kind === "heading" && entry.categoryId === categoryId,
    );
  if (!there) return null;
  return {
    category_id: categoryId,
    channel_ids: putBefore(channelsIn(entries, categoryId), id, after),
  };
}

/** A category's own channels, in order. */
function channelsIn(
  entries: readonly ArrangeEntry[],
  categoryId: string | null,
): string[] {
  return entries.flatMap((entry) =>
    entry.kind === "channel" && entry.categoryId === categoryId
      ? [entry.id]
      : [],
  );
}

/** `ids` with `id` before the first of `after` that is there, or last. */
function putBefore(
  ids: readonly string[],
  id: string,
  after: readonly string[],
): string[] {
  const rest = ids.filter((each) => each !== id);
  const next = after.find((each) => rest.includes(each));
  rest.splice(next === undefined ? rest.length : rest.indexOf(next), 0, id);
  return rest;
}

/** Where a moved channel landed, for a screen reader. */
export function movedAnnouncement({
  entries,
  at: index,
}: Pick<ChannelMove, "entries" | "at">): string {
  const entry = entries[index];
  if (!entry || entry.kind !== "channel") return "";
  let headingAt = index;
  while (headingAt > 0 && entries[headingAt]!.kind !== "heading")
    headingAt -= 1;
  const heading = entries[headingAt]!;
  let total = 0;
  for (let i = headingAt + 1; i < entries.length; i += 1) {
    if (entries[i]!.kind === "heading") break;
    total += 1;
  }
  const label =
    heading.kind === "heading" ? heading.label : DEFAULT_GROUP_LABEL;
  return `${entry.name} moved to ${index - headingAt} of ${total} in ${label}`;
}

/** A category moved: which one, and the chapter's categories in their new order. */
export interface CategoryMove {
  category: ArrangeCategoryInput;
  ids: string[];
}

/**
 * The chapter's categories with `id` moved to `place`, its place among the
 * ones in `drawn`, for `PUT /v1/channels/categories/order`, which takes the
 * whole order. It lands just above the category drawn under it, or just under
 * the last one drawn, so one a list isn't showing keeps its place. `null` when
 * it can't move there or is there already. The default group is no category: it
 * always heads the list.
 */
export function placeCategory(
  categories: readonly ArrangeCategoryInput[],
  id: string | null | undefined,
  place: number,
  drawn: readonly string[] = categories.map((each) => each.id),
): CategoryMove | null {
  const category = categories.find((each) => each.id === id);
  const from = category ? drawn.indexOf(category.id) : -1;
  const others = drawn.filter((each) => each !== id);
  const fits = place >= 0 && place <= others.length && place !== from;
  if (!category || from < 0 || !fits) return null;
  const ids = categories.map((each) => each.id).filter((each) => each !== id);
  const under = others[place];
  const at =
    under === undefined
      ? ids.indexOf(others[place - 1]!) + 1
      : ids.indexOf(under);
  ids.splice(at, 0, category.id);
  return { category, ids };
}

/**
 * As `putChannelBack`, for a category: `now` with `id` back where it was in
 * `before`, above what came after it there. `null` once it is gone.
 */
export function putCategoryBack(
  now: readonly ArrangeCategoryInput[],
  id: string,
  before: readonly ArrangeCategoryInput[],
): string[] | null {
  const ids = now.map((each) => each.id);
  const was = before.map((each) => each.id);
  return ids.includes(id)
    ? putBefore(ids, id, was.slice(was.indexOf(id) + 1))
    : null;
}

/** Where a moved category landed, for a screen reader. */
export function categoryMovedAnnouncement({
  category,
  ids,
}: CategoryMove): string {
  return `${category.name} moved to ${ids.indexOf(category.id) + 1} of ${ids.length} categories`;
}

/**
 * Arrange channels' words (#7696), for the new tree's screen and today's
 * (`app/(app)/arrange-channels.tsx`), whose failure and permission lines
 * these are. `list` and `privateChannel` are the new screen's own: today's
 * names every row "Channel <name>" or "Private channel <name>", the new one
 * a public channel by its name alone, as the channel list does. No
 * subtitle: Paul kept "Everyone in the chapter sees this order" off
 * (2026-12-11, #6458).
 */
export const ARRANGE_CHANNELS_WORDS = {
  title: ARRANGE_CHANNELS_LABEL,
  list: "Channels and categories",
  privateChannel: (name: string) => `Private channel ${name}`,
  cantArrange: "Only officers who manage channels can arrange them.",
  loadFailed: "Couldn't load the channels.",
  saveFailed: "Couldn't save the channel order.",
  categoryFailed: "Couldn't move the category.",
  moved: FRATERNAL_ORDER_WORDS.moved,
  undoFailed: FRATERNAL_ORDER_WORDS.undoFailed,
} as const;
