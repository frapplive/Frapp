import type { SendPlanCanceledEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** A chapter canceled because something is missing, to Frapp's team (#8877). */
export function planCanceledEmail(
  params: SendPlanCanceledEmailParams,
): EmailContent {
  const chapter = clipName(params.chapterName) ?? 'A chapter';
  const title = `${chapter} canceled: something is missing`;
  return {
    subject: title,
    heading: title,
    blocks: [{ kind: 'line', text: params.comment ?? 'They typed nothing.' }],
    footer: emailFooter(null),
  };
}
