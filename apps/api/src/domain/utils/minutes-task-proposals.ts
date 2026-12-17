import {
  actionItemEventOf,
  readMeetingContent,
  taskTitleFrom,
  type MeetingActionItem,
} from '@repo/validation';
import { actionItemKey } from './minutes-action-item-key';
import { actionItemWhoSplit } from './minutes-action-item-who';

export { actionItemKey };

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
 * people, the same day, and never points.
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
    /** Several named members (#6631): a copy each when it is accepted. */
    assignee_ids?: string[];
    /**
     * Everyone the meeting invites (#6631). Who that is is read when the
     * suggestion is accepted, as posting reads it when the minutes post.
     */
    meeting_invited?: true;
    due_date: string | null;
    /**
     * The event the item says to create (#8159), when it is written as
     * "Create event: <name>" (`actionItemEventOf`): the card then starts on
     * Event. Absent on every other item.
     */
    event?: { name: string; date: string | null };
  };
  /** The action item as the minutes write it: where the task came from. */
  quote: string;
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
 * Who the item is for, as a suggested task says it: the one member, the
 * several, or everyone the meeting invites (`actionItemWhoSplit`). With nobody
 * the officer picks.
 */
function proposalWho(
  item: MeetingActionItem,
): Pick<
  MinutesTaskProposal['payload'],
  'assignee_id' | 'assignee_ids' | 'meeting_invited'
> {
  const who = actionItemWhoSplit(item);
  if (who.invited) return { assignee_id: null, meeting_invited: true };
  if (who.several.length > 0) {
    return { assignee_id: null, assignee_ids: who.several };
  }
  return { assignee_id: who.one };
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
        ...proposalWho(item),
        due_date: item.due_date,
        ...eventOf(text, item.due_date),
      },
      quote: text,
    });
  }
  return proposals;
}

function eventOf(
  text: string,
  dueDate: string | null,
): { event?: { name: string; date: string | null } } {
  const event = actionItemEventOf(text, dueDate);
  return event ? { event } : {};
}

/** The text the quotes are checked against: the action items, one a line. */
export function actionItemsText(content: unknown): string {
  return readMeetingContent(content)
    .action_items.map((item: MeetingActionItem) => item.text.trim())
    .join('\n');
}
