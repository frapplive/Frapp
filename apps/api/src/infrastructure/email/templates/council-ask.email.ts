import {
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  councilAskerLine,
} from '@repo/validation';
import type { SendCouncilAskEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * A council invited the chapter, or a chapter asks to join the council
 * (#8916), to each officer who can answer. A reminder is the same email
 * under a subject that says it still waits.
 */
export function councilAskEmail(
  params: SendCouncilAskEmailParams,
): EmailContent {
  const council = clipName(params.councilName) ?? 'A council';
  const chapter = clipName(params.chapterName) ?? 'A chapter';
  const invite = params.askedBy === 'council';
  const asker = params.asker;
  const by = asker
    ? councilAskerLine({
        name: clipName(asker.name) ?? asker.name,
        title: clipName(asker.title),
      })
    : null;
  const sees = invite ? COUNCIL_INVITE_WORDS.sees(params.recruits) : undefined;
  const lines = invite
    ? [`${by ?? council} invited ${chapter} on ${params.day}.`, sees]
    : [
        `${by ?? chapter} asked on ${params.day}${
          asker?.school_email ? ` from ${asker.school_email}` : ''
        }.`,
      ];
  const heading = invite
    ? COUNCIL_INVITE_WORDS.title(council)
    : COUNCIL_REQUEST_WORDS.title(chapter);
  const subject = invite
    ? params.reminder
      ? `${council} is waiting on ${chapter}`
      : `${council} invited ${chapter}`
    : params.reminder
      ? `${chapter} is waiting on ${council}`
      : `${chapter} asks to join ${council}`;
  return {
    subject,
    heading,
    blocks: [
      ...lines.flatMap((text) =>
        text ? [{ kind: 'line' as const, text }] : [],
      ),
      { kind: 'button', label: 'Answer', url: params.answerUrl },
    ],
    footer: emailFooter(null),
  };
}
