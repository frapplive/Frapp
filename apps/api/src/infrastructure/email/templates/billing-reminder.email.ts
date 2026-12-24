import type { SendBillingReminderEmailParams } from '#domain/adapters/email.interface';
import { billingReminderWords } from '#domain/constants/billing-reminder-words';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** What a chapter's officers should know about its plan (#8877). */
export function billingReminderEmail(
  params: SendBillingReminderEmailParams,
): EmailContent {
  const named = clipName(params.chapterName);
  const words = billingReminderWords(params.reminder, named ?? 'Your chapter');
  return {
    subject: words.title,
    heading: words.title,
    blocks: [
      ...words.email.map((text) => ({ kind: 'line' as const, text })),
      { kind: 'button', label: words.button, url: params.billingUrl },
      ...(words.note ? [{ kind: 'note' as const, text: words.note }] : []),
    ],
    footer: emailFooter(named),
  };
}
