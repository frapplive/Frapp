import { schoolPiecesSentence } from '@repo/validation';
import type { SendCouncilSchoolShareEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * A council shares with an address at its school (#8827): who, what, and the
 * page. The link carries nothing secret, since the page opens only for
 * someone signed in with this address.
 */
export function councilSchoolShareEmail(
  params: SendCouncilSchoolShareEmailParams,
): EmailContent {
  const council = clipName(params.councilName) ?? 'A council';
  const by = clipName(params.sharedBy);
  const title = `${council} shared its page with you`;
  return {
    subject: title,
    heading: title,
    blocks: [
      {
        kind: 'line',
        text: `${by ? `${by} added you. ` : ''}${schoolPiecesSentence(params.pieces)} Sign in with this address, ${params.to}.`,
      },
      { kind: 'button', label: 'Open', url: params.pageUrl },
    ],
    footer: emailFooter(null),
  };
}
