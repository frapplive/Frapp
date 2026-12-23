import type { SendInterestFormPushedUpEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * A form submitter's details went to the council once the chapter's link
 * was accepted (`ifc-recruitment.md` § Before the chapter's council link is
 * accepted).
 */
export function interestFormPushedUpEmail(
  params: SendInterestFormPushedUpEmailParams,
): EmailContent {
  const named = clipName(params.chapterName);
  // A missing name reads "The chapter" opening a line, "the chapter" inside one.
  const chapter = named ?? 'The chapter';
  const inLine = named ?? 'the chapter';
  const councilName = clipName(params.councilName);
  const council = councilName ?? 'its council';
  return {
    subject: `Your recruitment details went to ${councilName ?? 'the council'}`,
    heading: `Your details went to ${councilName ?? 'the council'}`,
    blocks: [
      `${chapter} has joined ${council} on Frapp. As the form you filled in said, your name, email, class year and phone now also go to ${council}, which keeps one recruitment list for your school.`,
      `The council sees which chapters you picked, and which one you join. It can share these details with staff at your school. Other chapters don't see that you signed up with ${inLine}.`,
      `To withdraw or delete your recruitment information, use the "Withdraw or delete my info" link in the confirmation email ${inLine}'s form sent you.`,
    ].map((text) => ({ kind: 'line' as const, text })),
    footer: emailFooter(named),
  };
}
