import {
  minutesActionItemMatchKey,
  type MeetingActionItem,
} from '@repo/validation';
import { actionItemKey } from './minutes-action-item-key';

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

/**
 * An item's who as the readers that hold one member apart from several say
 * it (a suggested task, the next draft's carried item, #6631): the one
 * member, the several, or everyone the meeting invites. A list of one is
 * the one member, as it is stored.
 */
export function actionItemWhoSplit(
  item: Pick<MeetingActionItem, 'owner_user_id' | 'assignee_ids' | 'audience'>,
): { one: string | null; several: string[]; invited: boolean } {
  const who = actionItemWho(item);
  if (who?.kind === 'invited') return { one: null, several: [], invited: true };
  const ids = who?.userIds ?? [];
  return ids.length > 1
    ? { one: null, several: ids, invited: false }
    : { one: ids[0] ?? null, several: [], invited: false };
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
 * left off.
 *
 * **An owner wins over a wider who sent beside it.** The editors from before
 * #6449 change an item by spreading what they read and setting
 * `owner_user_id`, so an officer who picks one member there sends that owner
 * with the stored `assignee_ids` or `audience` still attached; a build that
 * knows the fields sends a null owner with them. Both together is therefore
 * that officer's pick of one member, never a refusal of their whole save.
 *
 * Null only for several members and an audience together, which no editor
 * sends by spreading and a save refuses rather than guess.
 */
export function normalizedActionItemWho(
  item: MeetingActionItem,
): MeetingActionItem | null {
  const several = [...new Set(item.assignee_ids ?? [])];
  const rest: MeetingActionItem = { ...item };
  delete rest.assignee_ids;
  delete rest.audience;
  if (item.owner_user_id !== null) return rest;
  if (several.length > 0 && item.audience != null) return null;
  if (item.audience != null) return { ...rest, audience: item.audience };
  if (several.length === 1) return { ...rest, owner_user_id: several[0] };
  if (several.length > 1) return { ...rest, assignee_ids: several };
  return rest;
}

/**
 * A save from a build that drops fields it doesn't know (a phone build from
 * before #6449 sends `owner_user_id` alone) keeps the wider who: an item sent
 * with neither `assignee_ids` nor `audience` and with no owner takes them
 * from the stored item with the same words. Naming an owner replaces them,
 * since that officer chose one member; sending either field, null included,
 * is that client's own answer. By the item's words only: unlike
 * `keepActionItemDetails` there is no fallback by place, so an item such a
 * build rewords comes back with nobody, which is what that build showed.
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
 * The items of posted minutes that name someone, in the minutes' order: what
 * posting makes tasks of. Two items that read the same are one task, made
 * from the first of them that names someone, and an item of only punctuation
 * names nothing to do.
 */
export function namedActionItems(items: readonly MeetingActionItem[]): {
  key: string;
  item: MeetingActionItem;
  who: NonNullable<ActionItemWho>;
}[] {
  return keyedActionItems(items, actionItemWho).map(({ key, item, value }) => ({
    key,
    item,
    who: value,
  }));
}

/**
 * The items `pick` finds something in, in the minutes' order, each keyed by
 * its fingerprint (`actionItemKey`): what posting makes tasks of
 * (`namedActionItems`) or sends as messages. Two items that read the same
 * are one, the first of them `pick` takes, and an item of only punctuation
 * is none, so tasks and messages always agree on which item is which.
 */
export function keyedActionItems<T>(
  items: readonly MeetingActionItem[],
  pick: (item: MeetingActionItem) => T | null | undefined,
): { key: string; item: MeetingActionItem; value: NonNullable<T> }[] {
  const empty = actionItemKey('');
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const text = item.text.trim();
    const key = actionItemKey(text);
    const value = pick(item);
    if (!text || value == null || key === empty || seen.has(key)) return [];
    seen.add(key);
    return [{ key, item, value }];
  });
}
