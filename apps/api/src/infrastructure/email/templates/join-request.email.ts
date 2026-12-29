import type { SendJoinRequestEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** Someone asked to join a council, or was let in (#8757). */
export function joinRequestEmail(
  params: SendJoinRequestEmailParams,
): EmailContent {
  const title = clipName(params.title) ?? params.title;
  return {
    subject: title,
    heading: title,
    blocks: [{ kind: 'button', label: params.open, url: params.councilUrl }],
    footer: emailFooter(null),
  };
}
