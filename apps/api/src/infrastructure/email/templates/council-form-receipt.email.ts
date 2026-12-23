import type { SendCouncilFormReceiptEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** The confirmation after signing up on a council's form (#8802). */
export function councilFormReceiptEmail(
  params: SendCouncilFormReceiptEmailParams,
): EmailContent {
  const named = clipName(params.councilName);
  const council = named ?? 'The council';
  const chapters = params.chapterNames.flatMap((name) => clipName(name) ?? []);
  return {
    subject: `You're signed up with ${named ?? 'the council'}`,
    heading: "You're signed up",
    blocks: [
      {
        kind: 'line',
        text: chapters.length
          ? `${council} and the chapters you picked have your details, and will be in touch about recruitment.`
          : `${council} has your details, and will be in touch about recruitment.`,
      },
      ...(chapters.length
        ? [
            {
              kind: 'facts' as const,
              rows: [
                {
                  label: chapters.length === 1 ? 'Chapter' : 'Chapters',
                  value: chapters.join(', '),
                },
              ],
            },
          ]
        : []),
      { kind: 'link', label: 'Change my chapters', url: params.formUrl },
      {
        kind: 'link',
        label: 'Withdraw or delete my info',
        url: params.withdrawUrl,
      },
    ],
    footer: emailFooter(named),
  };
}
