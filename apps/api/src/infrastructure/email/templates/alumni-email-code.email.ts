import type { SendAlumniEmailCodeParams } from '#domain/adapters/email.interface';
import { emailFooter, type EmailContent } from '../layout/email-layout';

/**
 * The code that proves an email for after graduation (#8922), in the school
 * code's shape. No link: the code is typed into the screen that asked for it.
 */
export function alumniEmailCodeEmail(
  params: SendAlumniEmailCodeParams,
): EmailContent {
  return {
    subject: `${params.code} is your Frapp code`,
    heading: 'Email after graduation',
    blocks: [
      {
        kind: 'code',
        lead: 'Your code to add this email to your Frapp account:',
        code: params.code,
      },
      {
        kind: 'note',
        text: `It works for ${params.validMinutes} minutes. If you didn't ask for it, you can ignore this email; nothing changes until the code is typed in Frapp.`,
      },
    ],
    footer: emailFooter(null),
  };
}
