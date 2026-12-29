import { z } from 'zod';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  clockTime,
  longDay,
  quoted,
} from '../ask/agent/tools-chapter/chapter-tool-kit';
import { nameInLine } from '../ask/ask-lines';

/**
 * What every tool answers a connected app with (#8039). One shape, so one card
 * draws all of them (`interface/mcp/card-view.ts`) and the app's AI reads the
 * same facts. Nothing is written for the card alone but its layout.
 */

const itemSchema = z.object({
  kind: z.enum(['event', 'task', 'agenda', 'decision', 'step', 'person']),
  name: z.string(),
  /** The line under the name. */
  detail: z.string().nullable(),
  /** The day it is on or due, `YYYY-MM-DD` in the member's time zone. */
  date: z.string().nullable(),
  /** Whose it is, by name. */
  person: z.string().nullable(),
  /** Whole days past due; 0 is due earlier today. Null when it isn't late. */
  days_late: z.number().int().nullable(),
  /** The full wording, when `name` is a short form of it. */
  full: z.string().nullable(),
});

export const appAnswerSchema = z.object({
  title: z.string(),
  detail: z.string().nullable(),
  groups: z.array(
    z.object({ heading: z.string().nullable(), items: z.array(itemSchema) }),
  ),
  /** How many more there are than the groups hold. */
  more: z.number().int(),
  /** What else the AI should know. The card doesn't show it. */
  note: z.string().nullable(),
  open: z.object({ label: z.string(), url: z.string() }),
});

export type AppAnswerItem = z.infer<typeof itemSchema>;
export type AppAnswer = z.infer<typeof appAnswerSchema>;

/** The most items one answer holds. */
const ANSWER_ITEMS_MAX = 60;

/** An item with only what it has; the rest is null. */
export function item(
  kind: AppAnswerItem['kind'],
  name: string,
  rest: Partial<Omit<AppAnswerItem, 'kind' | 'name'>> = {},
): AppAnswerItem {
  return {
    kind,
    name,
    detail: null,
    date: null,
    person: null,
    days_late: null,
    full: null,
    ...rest,
  };
}

/** The first {@link ANSWER_ITEMS_MAX} of `items`, and how many that leaves out. */
export function capped<T>(items: readonly T[]): { shown: T[]; more: number } {
  const shown = items.slice(0, ANSWER_ITEMS_MAX);
  return { shown, more: items.length - shown.length };
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** "6 days late", "due earlier today". */
function lateWords(days: number): string {
  if (days === 0) return 'due earlier today';
  return `${days} ${days === 1 ? 'day' : 'days'} late`;
}

/**
 * The answer in words, for an app that draws no card and for the AI in one
 * that does. The day it is asked comes first, since an AI's own idea of today
 * is often wrong.
 */
export function answerText(
  answer: AppAnswer,
  context: { now: Date; timeZone: string },
): string {
  const lines = [
    `Today is ${longDay(localDateIn(context.now, context.timeZone), context.timeZone)}, ${clockTime(context.now.toISOString(), context.timeZone)} (${context.timeZone}).`,
    answer.detail ? `${answer.title} (${answer.detail})` : answer.title,
  ];
  for (const group of answer.groups) {
    if (group.heading) lines.push(`${group.heading}:`);
    for (const entry of group.items) {
      const facts = [
        entry.date ? longDay(entry.date, context.timeZone) : null,
        entry.detail,
        entry.days_late === null ? null : lateWords(entry.days_late),
      ].filter(Boolean);
      // Members typed these, so none can read as a fact beside it.
      const name =
        entry.kind === 'person' ? nameInLine(entry.name) : quoted(entry.name);
      lines.push(`- ${name}${facts.length > 0 ? `: ${facts.join(', ')}` : ''}`);
      if (entry.full) lines.push(`  In full: ${entry.full}`);
    }
  }
  if (answer.more > 0) lines.push(`And ${answer.more} more in Frapp.`);
  if (answer.note) lines.push(answer.note);
  lines.push(`${answer.open.label}: ${answer.open.url}`);
  return lines.join('\n');
}
