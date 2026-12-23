import type { SendSuggestionEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * What the suggestions board owes the Frapp team (#8869): a new suggestion,
 * or a report with the words as they were when it was sent.
 */
export function suggestionEmail(
  params: SendSuggestionEmailParams,
): EmailContent {
  const { mail } = params;
  const by = [clipName(mail.by), clipName(mail.chapter_name)]
    .filter(Boolean)
    .join(', ');
  const report = mail.kind === 'report';
  const title = report
    ? `Reported on the suggestions board: ${(mail.reason ?? 'other').replace(/_/g, ' ')}`
    : `Suggestion: ${mail.title}`;
  const rows: [string, string | null][] = report
    ? [
        ['Reported', mail.text],
        ['On', mail.title],
        ['Note', mail.note],
        ['Reported by', by],
      ]
    : [
        ['Details', mail.text],
        ['From', by],
      ];
  return {
    subject: title,
    heading: title,
    blocks: [
      {
        kind: 'facts',
        rows: rows.flatMap(([label, value]) =>
          value ? [{ label, value }] : [],
        ),
      },
      { kind: 'button', label: 'Open', url: params.url },
    ],
    footer: emailFooter(null),
  };
}
