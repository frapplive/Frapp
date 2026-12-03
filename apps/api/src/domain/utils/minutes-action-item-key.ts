import { createHash } from 'node:crypto';
import { minutesActionItemMatchKey } from '@repo/validation';

/**
 * Which action item this is, within its minutes: a fingerprint of its words.
 * The same item after a fix to its capitals, spacing or punctuation is still
 * the same item, so an officer who tidies posted minutes is not asked about
 * a task twice. The words are matched as both apps match an item to its
 * suggestion (`minutesActionItemMatchKey`, #6051), so the two never drift.
 */
export function actionItemKey(text: string): string {
  return createHash('sha256')
    .update(minutesActionItemMatchKey(text))
    .digest('hex')
    .slice(0, 32);
}

/**
 * The action items of posted minutes that were told as messages at posting
 * (`meeting_action_item_messages`, #6693), by `actionItemKey`: done, so no
 * longer open to carry into the next draft or suggest for its agenda. Every
 * row counts. A send that failed gives its claim back, so its item has no
 * row; a row with no message is one being sent, one delivered but not
 * recorded (kept as sent on purpose), or one whose message was deleted
 * since, and each was told. `MinutesMessagesService.sentKeys` reads the
 * same rows for another question (may it be suggested as a task again),
 * where a stale claim with no message is free again.
 */
export function toldItemKeys(
  rows: readonly { item_key: string }[],
): Set<string> {
  return new Set(rows.map((row) => row.item_key));
}

/** Whether an item's words are those of an item told at posting. */
export function wasTold(text: string, told: ReadonlySet<string>): boolean {
  return told.size > 0 && told.has(actionItemKey(text.trim()));
}
