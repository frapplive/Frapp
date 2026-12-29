import { WEB_ADDRESS_PARAMS } from '@repo/validation';

/** Where a card's button opens: paths on the web app, whose origin the service adds. */

const events = WEB_ADDRESS_PARAMS.events;

export const CALENDAR_HREF = '/events';
/** Everyone's tasks. */
export const CHAPTER_TASKS_HREF = `/events?${events.view}=tasks&${events.whose}=chapter`;
export const MEMBERS_HREF = '/members';

export function memberHref(userId: string): string {
  return `/members?${WEB_ADDRESS_PARAMS.members.member}=${encodeURIComponent(userId)}`;
}
