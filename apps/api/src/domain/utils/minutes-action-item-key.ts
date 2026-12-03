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
