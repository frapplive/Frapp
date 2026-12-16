import type { SendInterestFormReceiptEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** The confirmation after an interest-form submission (#5977). */
export function interestFormReceiptEmail(
  params: SendInterestFormReceiptEmailParams,
): EmailContent {
  const named = clipName(params.chapterName);
  const chapter = named ?? 'The chapter';
  const council = clipName(params.councilName);
  return {
    subject: `You're on ${named ?? 'the chapter'}'s recruitment list`,
    heading: `You're on ${named ?? 'the chapter'}'s list`,
    blocks: [
      {
        kind: 'line',
        text: `${chapter} has your details and will be in touch about recruitment.`,
      },
      ...(council
        ? [
            {
              kind: 'line' as const,
              text: `Your name, email, class year and phone also went to ${council}, which keeps one recruitment list for your school.`,
            },
          ]
        : []),
      {
        kind: 'link',
        label: 'Withdraw or delete my info',
        url: params.withdrawUrl,
      },
      { kind: 'noteLink', lead: 'The form:', url: params.formUrl },
    ],
    footer: emailFooter(named),
  };
}
