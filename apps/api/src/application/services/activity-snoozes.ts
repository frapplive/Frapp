import type {
  ActivityItemKind,
  ActivityItemSnooze,
} from '#domain/entities/activity-item-read.entity';

/** A member's snoozes, split by whether they still hold at `now`. */
export interface Snoozes {
  /** `kind:id` → until, for snoozes that still hold. */
  active: Map<string, string>;
  /** `kind:id` → when the row came back, for snoozes that have ended. */
  ended: Map<string, number>;
}

export const NO_SNOOZES: Snoozes = { active: new Map(), ended: new Map() };

export function itemKey(kind: ActivityItemKind, id: string): string {
  return `${kind}:${id}`;
}

/** A member's snooze rows split at `now`; a row whose time won't parse is dropped. */
export function snoozesAt(
  rows: readonly ActivityItemSnooze[],
  now: number,
): Snoozes {
  const snoozes: Snoozes = { active: new Map(), ended: new Map() };
  for (const row of rows) {
    const until = new Date(row.until).getTime();
    if (Number.isNaN(until)) continue;
    const key = itemKey(row.kind, row.item_id);
    if (until > now) snoozes.active.set(key, row.until);
    else snoozes.ended.set(key, until);
  }
  return snoozes;
}

/**
 * Each row carrying `snoozed_until` while the caller's snooze on it holds. A
 * snoozed row is still served, so a client can list it under Snoozed and
 * bring it back on its own clock.
 */
export function withSnooze<T extends { snoozed_until: string | null }>(
  snoozes: Snoozes,
  kindOf: (row: NoInfer<T>) => ActivityItemKind,
  rows: T[],
  idOf: (row: T) => string,
): T[] {
  return rows.map((row) => {
    const until = snoozes.active.get(itemKey(kindOf(row), idOf(row)));
    return until === undefined ? row : { ...row, snoozed_until: until };
  });
}
