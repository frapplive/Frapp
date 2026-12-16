import type { SendSchoolCodeEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * The school name, the code large enough to read off a phone, and one line
 * on what it's for. No link: the code is typed into the screen that asked
 * for it, as sign-in's code is. No chapter sends it, so the footer names
 * only Frapp.
 */
export function schoolCodeEmail(
  params: SendSchoolCodeEmailParams,
): EmailContent {
  const school = clipName(params.schoolName);
  return {
    // "123456 is your Frapp code for Rensselaer Polytechnic Institute".
    subject: `${params.code} is your Frapp code for ${school ?? 'your school'}`,
    heading: school ?? 'Your school',
    blocks: [
      {
        kind: 'code',
        lead: 'Your code to verify this school email on Frapp:',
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
