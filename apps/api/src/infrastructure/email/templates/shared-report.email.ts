import type { SendSharedReportEmailParams } from '#domain/adapters/email.interface';
import { emailFooter, type EmailContent } from '../layout/email-layout';

/**
 * A message was reported in a conversation between chapters. No words, names
 * or chapters: the team page is where someone is allowed to read them.
 */
export function sharedReportEmail({
  reason,
  url,
}: SendSharedReportEmailParams): EmailContent {
  const title = `Reported message: ${reason.replace(/_/g, ' ')}`;
  return {
    subject: title,
    heading: title,
    blocks: [{ kind: 'button', label: 'Open', url }],
    footer: emailFooter(null),
  };
}
