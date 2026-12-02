import {
  minutesActionItemMatchKey,
  type MeetingActionItem,
} from '@repo/validation';

/**
 * Who an action item is for (#6449, `spec/behavior/meetings.md` § Tasks made
 * at posting): one member (`owner_user_id`, as always), several named members
 * (`assignee_ids`), or everyone the meeting invites (`audience`). An item
 * holds one of the three or none; with none it stays in the minutes and is
 * no task.
 */
export type ActionItemWho =
  { kind: 'members'; userIds: string[] } | { kind: 'invited' } | null;

export function actionItemWho(
  item: Pick<MeetingActionItem, 'owner_user_id' | 'assignee_ids' | 'audience'>,
): ActionItemWho {
  if (item.audience === 'invited') return { kind: 'invited' };
  const several = item.assignee_ids ?? [];
  if (several.length > 0) return { kind: 'members', userIds: [...several] };
  return item.owner_user_id
    ? { kind: 'members', userIds: [item.owner_user_id] }
    : null;
}

/** Every member an item names one by one, for the save's membership check. */
export function actionItemNamedMembers(
  item: Pick<MeetingActionItem, 'owner_user_id' | 'assignee_ids'>,
): string[] {
  return [
    ...(item.owner_user_id ? [item.owner_user_id] : []),
    ...(item.assignee_ids ?? []),
  ];
}

/**
 * An item as it is stored: a list of the same member twice is that member
 * once, a list of one is the item's owner, and an empty list or audience is
 * left off. Null when the item names more than one kind of who, which a
 * save refuses rather than guess which was meant.
 */
export function normalizedActionItemWho(
  item: MeetingActionItem,
): MeetingActionItem | null {
  const several = [...new Set(item.assignee_ids ?? [])];
  const kinds = [
    item.owner_user_id !== null,
    several.length > 0,
    item.audience != null,
  ].filter(Boolean).length;
  if (kinds > 1) return null;
  const rest: MeetingActionItem = { ...item };
  delete rest.assignee_ids;
  delete rest.audience;
  if (item.audience != null) return { ...rest, audience: item.audience };
  if (several.length === 1) return { ...rest, owner_user_id: several[0] };
  if (several.length > 1) return { ...rest, assignee_ids: several };
  return rest;
}

/**
 * A save from a client that doesn't know the wider who (a build from before
 * #6449 sends `owner_user_id` alone) keeps it, as it keeps `details`
 * (`keepActionItemDetails`): an item sent with neither `assignee_ids` nor
 * `audience` and with no owner takes them from the stored item with the same
 * words. Naming an owner replaces them, since that officer chose one member;
 * sending either field, null included, is that client's own answer.
 */
export function keepActionItemWho(
  next: readonly MeetingActionItem[],
  stored: readonly MeetingActionItem[],
): MeetingActionItem[] {
  const whoOf = new Map(
    stored.flatMap((item) =>
      (item.assignee_ids?.length ?? 0) > 0 || item.audience != null
        ? [[minutesActionItemMatchKey(item.text), item] as const]
        : [],
    ),
  );
  if (whoOf.size === 0) return [...next];
  return next.map((item) => {
    if (
      item.assignee_ids !== undefined ||
      item.audience !== undefined ||
      item.owner_user_id !== null
    ) {
      return item;
    }
    const kept = whoOf.get(minutesActionItemMatchKey(item.text));
    if (!kept) return item;
    return {
      ...item,
      ...(kept.audience != null
        ? { audience: kept.audience }
        : { assignee_ids: kept.assignee_ids }),
    };
  });
}

/**
 * The items of posted minutes that name someone, each once, in the minutes'
 * order: what posting makes tasks of. Two items that read the same are one
 * (the first), as they are one suggestion, and an item of only punctuation
 * names nothing to do. `keyOf` is `actionItemKey`.
 */
export function namedActionItems(
  items: readonly MeetingActionItem[],
  keyOf: (text: string) => string,
): {
  key: string;
  item: MeetingActionItem;
  who: NonNullable<ActionItemWho>;
}[] {
  const empty = keyOf('');
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const text = item.text.trim();
    const key = keyOf(text);
    if (!text || key === empty || seen.has(key)) return [];
    seen.add(key);
    const who = actionItemWho(item);
    return who ? [{ key, item, who }] : [];
  });
}
