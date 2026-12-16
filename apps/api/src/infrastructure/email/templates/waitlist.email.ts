import type { SendWaitlistJoinedEmailParams } from '#domain/adapters/email.interface';
import { emailFooter, type EmailContent } from '../layout/email-layout';

/** Where a reply to the waitlist mail goes; replying takes a chapter off the list. */
export const WAITLIST_REPLY_TO = 'team@frapp.live';

const WAITLIST_JOINED_SUBJECT = 'You are on the Frapp waitlist';

/** The marketing site's waitlist confirmation (#7520). No chapter sends it. */
export function waitlistJoinedEmail(
  params: SendWaitlistJoinedEmailParams,
): EmailContent {
  return {
    subject: WAITLIST_JOINED_SUBJECT,
    heading: 'You are on the list',
    blocks: [
      'Your chapter is on the Frapp waitlist.',
      `The first ${params.foundingCount} chapters on the list are founding chapters, and their first semester is free. We set them up in the order they joined, and we will email you when your chapter can start.`,
      'To come off the list, reply to this email.',
    ].map((text) => ({ kind: 'line' as const, text })),
    footer: emailFooter(null),
  };
}
