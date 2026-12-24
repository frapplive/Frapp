import { SetMetadata } from '@nestjs/common';

export const SUBSCRIPTION_FREE_TIER_KEY = 'subscription_free_tier';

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
 *   billing exception), and cutting off a calendar link or a Google
 *   connection, whose sync has no check of its own.
 * - **Taking your own things away**: a message, an album photo, a saved Ask
 *   chat, and turning Frapp Intelligence off.
 * - **A council's** invites, which a chapter can always answer.
 * - **A read sent as a POST**, which would otherwise count as a write.
 *
 * `subscription.decorator.spec.ts` holds the roster.
 */
export const FreeTier = () => SetMetadata(SUBSCRIPTION_FREE_TIER_KEY, true);
