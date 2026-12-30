import type { SendSharedReportEmailParams } from '#domain/adapters/email.interface';
import { emailFooter, type EmailContent } from '../layout/email-layout';

/**
 * Something was reported between chapters. No words, names or chapters: the team
 * page is where someone is allowed to read them.
 */
export function sharedReportEmail({
  reason,
  about,
  url,
}: SendSharedReportEmailParams): EmailContent {
  const title =
    about === 'declines'
      ? "5 of someone's last 10 requests were declined or blocked"
      : `Reported ${about ?? 'message'}: ${reason.replace(/_/g, ' ')}`;
  return {
    subject: title,
    heading: title,
    blocks: [{ kind: 'button', label: 'Open', url }],
    footer: emailFooter(null),
  };
}
