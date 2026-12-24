import { SetMetadata } from '@nestjs/common';

export const SUBSCRIPTION_FREE_TIER_KEY = 'subscription_free_tier';

/** `true` for the whole route, or the only body fields it stays open for. */
export type FreeTierMark = true | readonly string[];

/**
 * Marks a controller or route whose writes work whether or not the chapter
 * pays. Every other write is refused once the chapter is chat only
 * (`isChatOnly`); reads always work.
 *
 * What belongs here (Paul, 2026-12-23: "They keep chat only while not
 * paying. Everything else is read only"):
 *
 * - **Chat**, and what it needs: channels, photos, polls, inviting people,
 *   and who holds which role, so a new officer can take over and pay.
 * - **Paying**, or the chapter could never come back.
 * - **Safety**: reporting and blocking (App Store Guideline 1.2 has no
 *   billing exception), and disconnecting the chapter's Google Drive.
 * - **A member's own calendar link**, which only reads the calendar out, and
 *   whose sync has no check of its own, so it can always be cut off.
 * - **Taking your own things away**: a message, an album photo, a saved Ask
 *   chat, and turning Frapp Intelligence off. An officer taking away what
 *   someone else added is a change like any other, so a route only they can
 *   use doesn't belong.
 * - **A council's** approval and its chapters, and its invites and events,
 *   which a chapter can always answer. Its recruitment, events and school page
 *   are what it pays for.
 * - **A read sent as a POST**, which would otherwise count as a write.
 *
 * A route that saves many settings at once names the ones that stay open:
 * `@FreeTier({ fields })` lets a body through when it holds nothing else.
 *
 * `subscription.decorator.spec.ts` holds the roster.
 */
export const FreeTier = (only?: { fields: readonly string[] }) =>
  SetMetadata(
    SUBSCRIPTION_FREE_TIER_KEY,
    (only?.fields ?? true) satisfies FreeTierMark,
  );
