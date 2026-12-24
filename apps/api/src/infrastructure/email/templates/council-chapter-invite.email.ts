import type { SendCouncilChapterInviteEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * A council invites a chapter that isn't on Frapp yet (#9071). The link
 * carries nothing secret: the invite shows only to someone signed in with the
 * address this went to.
 */
export function councilChapterInviteEmail(
  params: SendCouncilChapterInviteEmailParams,
): EmailContent {
  const council = clipName(params.councilName) ?? 'A council';
  const chapter = clipName(params.chapterName) ?? 'your chapter';
  const title = params.reminder
    ? `${council} is waiting on ${chapter}`
    : `${council} invited ${chapter} to join it on Frapp`;
  return {
    subject: title,
    heading: title,
    blocks: [
      {
        kind: 'line',
        text: `Chat, events, tasks and recruitment for ${chapter}, in one place. Sign in with this address, ${params.to}.`,
      },
      { kind: 'button', label: `Set up ${chapter}`, url: params.setUpUrl },
    ],
    footer: emailFooter(clipName(params.councilName)),
  };
}
