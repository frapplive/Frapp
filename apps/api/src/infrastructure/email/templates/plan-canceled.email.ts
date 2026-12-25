import type { SendPlanCanceledEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** A chapter canceled, or nearly did, because something is missing (#8877). */
export function planCanceledEmail(
  params: SendPlanCanceledEmailParams,
): EmailContent {
  const chapter = clipName(params.chapterName) ?? 'A chapter';
  const title = `${chapter} ${params.stayed ? 'nearly canceled' : 'canceled'}: something is missing`;
  return {
    subject: title,
    heading: title,
    blocks: [{ kind: 'line', text: params.comment ?? 'They typed nothing.' }],
    footer: emailFooter(null),
  };
}
