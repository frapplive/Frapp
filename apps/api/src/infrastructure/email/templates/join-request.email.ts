import type { SendJoinRequestEmailParams } from '#domain/adapters/email.interface';
import { JOIN_REQUEST_WORDS } from '@repo/validation';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** Someone asked to join a council, to whoever started it (#8757). */
export function joinRequestEmail(
  params: SendJoinRequestEmailParams,
): EmailContent {
  const title = clipName(params.title) ?? params.title;
  return {
    subject: title,
    heading: title,
    blocks: [
      {
        kind: 'button',
        label: JOIN_REQUEST_WORDS.open,
        url: params.councilUrl,
      },
    ],
    footer: emailFooter(null),
  };
}
