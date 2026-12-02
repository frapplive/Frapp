import { createHash } from 'node:crypto';
import {
  minutesActionItemMatchKey,
  readMeetingContent,
  taskTitleFrom,
  type MeetingActionItem,
} from '@repo/validation';

/**
 * Suggested tasks from posted minutes (#4313, `spec/behavior/meetings.md`
 * § Suggested tasks).
 *
 * No model is called. By the time minutes are posted, each action item is
 * already structured (its text, an owner only when one was named, a due date
 * only when one was said), either typed by the officer or drafted from their
 * notes and checked line by line (`minutes-draft.ts`), and the officer has
 * read it. A second model call could only reword it, and would add a cost, a
 * consent question, a way to fail and a second place for a line in the notes
 * to be followed as an instruction. So a proposal is the action item, as
 * posted: its words as the title, its details as the description, the same
 * owner, the same day, and never points.
 */

export interface MinutesTaskProposal {
  /**
   * Which action item this is, within its minutes: a fingerprint of its
   * words, not the words. The same item is never proposed twice, whatever
   * became of the first proposal.
   */
  dedupeKey: string;
  payload: {
    title: string;
    description: string | null;
    assignee_id: string | null;
    due_date: string | null;
  };
  /** The action item as the minutes write it: where the task came from. */
  quote: string;
}

/**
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
 * The task's description: the item's context from the minutes (`details`,
 * Paul, 2026-12-01: "short, clear, actionable" titles with the context in
 * the description), after the whole line when the title had to be cut.
 * None when there is neither. The minutes it came from are the task's
 * `meeting_id` (#5562), named on screen as the meeting is called now, never
 * written into the text, where a renamed meeting would leave its old name.
 */
export function descriptionFrom(
  text: string,
  title: string,
  details?: string | null,
): string | null {
  const parts = [title === text ? '' : text, details?.trim() ?? ''].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join('\n\n') : null;
}

/**
 * An action item's task in words, however it becomes one (a suggestion, the
 * row's Create task, or posting): its words cut to a title, and its details
 * as the description.
 */
export function actionItemTaskWords(
  item: Pick<MeetingActionItem, 'text' | 'details'>,
): { title: string; description: string | null } {
  const text = item.text.trim();
  const title = taskTitleFrom(text);
  return { title, description: descriptionFrom(text, title, item.details) };
}

/**
 * One proposal per action item of these minutes, in their order. Two items
 * with the same words are one proposal (the first).
 */
export function taskProposalsFromMinutes(
  content: unknown,
): MinutesTaskProposal[] {
  const seen = new Set<string>();
  const proposals: MinutesTaskProposal[] = [];
  for (const item of readMeetingContent(content).action_items) {
    const text = item.text.trim();
    const dedupeKey = actionItemKey(text);
    // An item of only punctuation names nothing to do.
    if (!text || dedupeKey === actionItemKey('') || seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    proposals.push({
      dedupeKey,
      payload: {
        ...actionItemTaskWords(item),
        assignee_id: item.owner_user_id,
        due_date: item.due_date,
      },
      quote: text,
    });
  }
  return proposals;
}

/** The text the quotes are checked against: the action items, one a line. */
export function actionItemsText(content: unknown): string {
  return readMeetingContent(content)
    .action_items.map((item: MeetingActionItem) => item.text.trim())
    .join('\n');
}
