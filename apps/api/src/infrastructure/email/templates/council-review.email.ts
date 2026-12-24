import type {
  SendCouncilDecisionEmailParams,
  SendCouncilWaitingEmailParams,
} from '#domain/adapters/email.interface';
import {
  chapterInviteCount,
  COUNCIL_NOTICE_WORDS,
  COUNCIL_REVIEW_WORDS as WORDS,
  councilStarterLine,
} from '@repo/validation';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * A council waiting on the Frapp team (#8756): what there is to check it by,
 * and Review. After the council answered Ask for more, what it sent since.
 */
export function councilWaitingEmail(
  params: SendCouncilWaitingEmailParams,
): EmailContent {
  const { review } = params;
  const council = [clipName(review.council_name), clipName(review.school_name)]
    .filter(Boolean)
    .join(', ');
  const title = review.proof
    ? `A council sent more: ${council}`
    : `A new council is waiting: ${council}`;
  const rows: [string, string | null][] = [
    [
      WORDS.startedBy,
      councilStarterLine(
        clipName(review.started_by_name),
        clipName(review.started_title),
      ),
    ],
    [WORDS.schoolEmail, review.started_by_email],
    [
      WORDS.newAddress,
      review.adds_domain && WORDS.addsDomain(review.adds_domain),
    ],
    [WORDS.toCheck, review.reference],
    [WORDS.sentSince, review.proof],
    [WORDS.chapters, String(review.chapters_on_frapp)],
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
      { kind: 'button', label: 'Review', url: params.reviewUrl },
    ],
    footer: emailFooter(null),
  };
}

/** The Frapp team's answer, to the person who started the council (#8756). */
export function councilDecisionEmail(
  params: SendCouncilDecisionEmailParams,
): EmailContent {
  const council = clipName(params.councilName) ?? 'Your council';
  const school = clipName(params.schoolName);
  const named = school ? `${council} at ${school}` : council;
  const invites = params.invitesSent;
  const approved = params.decision === 'approve';
  return {
    subject: approved
      ? 'Your council is approved'
      : "We couldn't confirm your council",
    heading: approved
      ? 'Your council is approved'
      : "We couldn't confirm your council",
    blocks: [
      {
        kind: 'line',
        text: approved
          ? `${named} is ready.${
              invites > 0
                ? ` The ${chapterInviteCount(invites)} you set up ${
                    invites === 1 ? 'has' : 'have'
                  } gone out.`
                : ''
            }`
          : `${named} is still pending. ${COUNCIL_NOTICE_WORDS.askedLine}`,
      },
      { kind: 'button', label: 'Open your council', url: params.councilUrl },
    ],
    footer: emailFooter(null),
  };
}
