import { eventIsDated, eventTiming } from '@repo/validation';
import type { Event } from '#domain/entities/event.entity';
import { localDateIn } from '#domain/utils/zoned-time';
import { clockTime } from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { oneLine } from '../../ask/ask-lines';
import { daysBetween } from '../app-answer';
import type { AppToolContext } from '../app-tool';

/** How a day and a time read on a card, and in the member's own zone. */

export function today(context: AppToolContext): string {
  return localDateIn(context.now, context.timeZone);
}

function firstDay(event: Event, context: AppToolContext): string {
  return eventIsDated(event) && event.start_date
    ? event.start_date
    : localDateIn(new Date(event.start_time), context.timeZone);
}

/** It began on an earlier day and is still going. */
function runsFromBefore(event: Event, context: AppToolContext): boolean {
  return firstDay(event, context) < today(context) && !isOver(event, context);
}

function isOver(event: Event, context: AppToolContext): boolean {
  return Date.parse(event.end_time) < context.now.getTime();
}

/** The day an event is on: its first, or today while it is still running. */
export function eventDay(event: Event, context: AppToolContext): string {
  return runsFromBefore(event, context)
    ? today(context)
    : firstDay(event, context);
}

/** "8:00 PM", or what a day with no time says. */
function eventTime(event: Event, context: AppToolContext): string {
  if (!eventIsDated(event)) {
    if (!runsFromBefore(event, context)) {
      return clockTime(event.start_time, context.timeZone);
    }
    const last = localDateIn(new Date(event.end_time), context.timeZone);
    return `On now, until ${
      last === today(context)
        ? clockTime(event.end_time, context.timeZone)
        : cardDay(last)
    }`;
  }
  return eventTiming(event) === 'time_tbd' ? 'Time not set' : 'All day';
}

/** "8:00 PM, chapter house, required". */
export function eventLine(
  event: Event,
  context: AppToolContext,
  required: boolean,
): string {
  return [
    eventTime(event, context),
    oneLine(event.location),
    isOver(event, context) ? 'already happened' : '',
    event.is_tentative ? 'might not happen' : '',
    required ? 'required' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** "Sunday, December 6 at 7:00 PM", for the head of a card about one event. */
export function eventHeading(event: Event, context: AppToolContext): string {
  const day = cardDay(firstDay(event, context));
  if (!eventIsDated(event)) {
    return `${day} at ${clockTime(event.start_time, context.timeZone)}`;
  }
  return eventTiming(event) === 'time_tbd' ? `${day}, time not set` : day;
}

/** "Sunday, December 6". */
export function cardDay(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
}

/** "due Tuesday" this coming week, "due December 11" otherwise. */
export function dueWords(date: string, context: AppToolContext): string {
  const ahead = daysBetween(today(context), date);
  if (ahead === 0) return 'due today';
  return `due ${new Intl.DateTimeFormat('en-US', {
    ...(ahead > 0 && ahead < 7
      ? { weekday: 'long' }
      : { month: 'long', day: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(date))}`;
}

/** Whole days a late task is past its day, or null when it isn't late. */
export function daysLate(
  dueOn: string | null,
  late: boolean,
  context: AppToolContext,
): number | null {
  if (!late || !dueOn) return null;
  const days = daysBetween(dueOn, today(context));
  return days >= 0 ? days : null;
}
