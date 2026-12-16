import type { SendInterestFormCodeEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * The interest form's one-time code (#5977). The subject is "123456 is your
 * Frapp code", with no chapter name: a chapter names itself, and the form
 * sends to any address a stranger types, so its free text stays out of the
 * subject a phishing attempt would borrow (as the invite's does).
 */
export function interestFormCodeEmail(
  params: SendInterestFormCodeEmailParams,
): EmailContent {
  const chapter = clipName(params.chapterName);
  return {
    subject: `${params.code} is your Frapp code`,
    heading: chapter ?? 'The chapter',
    blocks: [
      {
        kind: 'code',
        lead: 'Your code to check your email on the interest form:',
        code: params.code,
      },
      {
        kind: 'note',
        text: `It works for ${params.validMinutes} minutes. If you didn't ask for it, you can ignore this email; nothing is sent to anyone until the code is typed on the form.`,
      },
    ],
    footer: emailFooter(chapter),
  };
}
