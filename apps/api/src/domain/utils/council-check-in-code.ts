import { createHmac } from 'node:crypto';
import {
  CHECK_IN_TOKEN_WINDOW_MS,
  mintCheckInToken,
  verifyCheckInToken,
} from './check-in-token';
import { constantTimeEquals } from './constant-time';

/**
 * The codes a council event is checked in to with (#8909;
 * `spec/behavior/council-events.md` § The code).
 *
 * - The **live code** is the rotating check-in token chapter events mint
 *   (`check-in-token.ts`), signed over this event's id.
 * - The **picture's code** never changes, for a slide with no internet. It
 *   works only while check-in is open, which is all that limits it.
 * - A **pass** is what a good code turns into: it lasts long enough to fill in
 *   the form or sign in, which outlasts a code that changes every 30 seconds.
 */

/** How long after a scan its pass still checks someone in. */
export const COUNCIL_PASS_MS = 10 * 60_000;

export type CouncilCodeKind = 'live' | 'picture';

function sign(purpose: string, value: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`council-event.${purpose}.${value}`)
    .digest('base64url');
}

export function councilLiveCode(
  eventId: string,
  secret: string,
  nowMs: number,
): { token: string; rotatesInMs: number; windowMs: number } {
  const { token, rotatesInMs } = mintCheckInToken(eventId, secret, nowMs, '');
  return { token, rotatesInMs, windowMs: CHECK_IN_TOKEN_WINDOW_MS };
}

export function councilPictureCode(eventId: string, secret: string): string {
  return sign('picture', eventId, secret);
}

/** Which of the event's codes this is, or null when it is neither now. */
export function councilCodeKind(
  token: string,
  eventId: string,
  secret: string,
  nowMs: number,
): CouncilCodeKind | null {
  const live = verifyCheckInToken(token, eventId, secret, nowMs);
  const picture = constantTimeEquals(
    token,
    councilPictureCode(eventId, secret),
  );
  if (live) return 'live';
  return picture ? 'picture' : null;
}

export function mintCouncilPass(
  eventId: string,
  secret: string,
  nowMs: number,
): string {
  const until = String(nowMs + COUNCIL_PASS_MS);
  return `${until}.${sign('pass', `${eventId}.${until}`, secret)}`;
}

export function verifyCouncilPass(
  pass: string,
  eventId: string,
  secret: string,
  nowMs: number,
): boolean {
  const [until = '', signature = ''] = pass.split('.');
  const signed = constantTimeEquals(
    signature,
    sign('pass', `${eventId}.${until}`, secret),
  );
  return signed && Number(until) > nowMs;
}
