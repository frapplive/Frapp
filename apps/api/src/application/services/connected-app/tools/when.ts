import { eventIsDated, eventTiming } from '@repo/validation';
import type { Event } from '#domain/entities/event.entity';
import { localDateIn, parseLocalDate } from '#domain/utils/zoned-time';
import { clockTime } from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { oneLine } from '../../ask/ask-lines';
import { memberAttendance } from '../../event-role-targeting';
import { daysBetween, item, type AppAnswerItem } from '../app-answer';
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
        : cardDay(last, context)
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

/** What this event asks of the member: to be there, or nothing. */
export function askedTo(event: Event, context: AppToolContext) {
  return memberAttendance(event, context.member.role_ids, context.userId);
}

/** An event among others, on its day. */
export function eventItem(
  event: Event,
  context: AppToolContext,
): AppAnswerItem {
  const asked = askedTo(event, context);
  return item('event', oneLine(event.name), {
    date: eventDay(event, context),
    detail: [
      // Nobody is required at an event on the calendar only (#6098).
      eventLine(event, context, !event.calendar_only && asked === 'required'),
      // An officer who can edit events sees the ones that leave them out.
      asked === 'not_invited' ? 'not invited' : '',
    ]
      .filter(Boolean)
      .join(', '),
  });
}

/** "Sunday, December 6 at 7:00 PM", for the head of a card about one event. */
export function eventHeading(event: Event, context: AppToolContext): string {
  const day = cardDay(firstDay(event, context), context);
  if (!eventIsDated(event)) {
    return `${day} at ${clockTime(event.start_time, context.timeZone)}`;
  }
  return eventTiming(event) === 'time_tbd' ? `${day}, time not set` : day;
}

/** Half a year: past it, a day with no year could be either of two. */
const YEAR_SAID_DAYS = 180;

/** "Sunday, December 6", with its year when that is a long way off. */
export function cardDay(date: string, context: AppToolContext): string {
  // Minutes keep a day as it was written, real or not.
  if (!parseLocalDate(date)) return date;
  const far = Math.abs(daysBetween(today(context), date)) > YEAR_SAID_DAYS;
  return new Intl.DateTimeFormat('en-US', {
    ...(far ? { year: 'numeric' as const } : {}),
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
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
