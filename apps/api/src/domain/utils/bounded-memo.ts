/**
 * Store `value` under `key` as the newest entry of an in-process memo, and
 * drop the oldest entries once it holds more than `max`.
 *
 * A Map iterates in insertion order, so re-inserting keeps the keys heard from
 * most recently at the end, and the first key is the one heard from longest
 * ago. The memos that use this (the session sync, time zones, the app a
 * member uses, rendered calendar feeds) only save work: losing an entry costs
 * one more read or write, never a wrong answer.
 */
export function rememberBounded<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  max: number,
): void {
  map.delete(key);
  map.set(key, value);
  for (const oldest of map.keys()) {
    if (map.size <= max) return;
    map.delete(oldest);
  }
}
