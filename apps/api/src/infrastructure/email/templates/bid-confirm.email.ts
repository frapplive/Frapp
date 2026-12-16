import type { SendBidConfirmEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** "Chris from FIJI recorded that you accepted their bid. …" */
function bidConfirmLine(params: SendBidConfirmEmailParams): string {
  const chapter = clipName(params.chapterName) ?? 'A chapter';
  const recorder = clipName(params.recorderName);
  const who = recorder ? `${recorder} from ${chapter}` : chapter;
  return `${who} recorded that you accepted their bid. If that's right, confirm it with one tap. If it isn't, ignore this email and nothing changes.`;
}

function bidConfirmFootnote(params: SendBidConfirmEmailParams): string {
  const days = params.expiresInDays;
  if (days === null) return "If you didn't accept, you can ignore this email.";
  return `The bid expires in ${days === 1 ? '1 day' : `${days} days`} if it isn't confirmed.`;
}

/**
 * A recorded bid acceptance's one-tap confirmation (#5973): "Confirm you
 * accepted FIJI's bid" (Winston's UI design v8 § 3b). Prospect-facing, so
 * it says "bid" and the chapter's name, never the chapter's own word for
 * recruitment (`ifc-recruitment.md` § Words used here).
 */
export function bidConfirmEmail(
  params: SendBidConfirmEmailParams,
): EmailContent {
  const chapter = clipName(params.chapterName);
  return {
    subject: `Confirm you accepted ${chapter ?? 'a chapter'}'s bid`,
    heading: chapter ?? 'Your bid',
    blocks: [
      { kind: 'line', text: bidConfirmLine(params) },
      {
        kind: 'button',
        label: 'Confirm my acceptance',
        url: params.confirmUrl,
      },
      { kind: 'note', text: bidConfirmFootnote(params) },
    ],
    footer: emailFooter(chapter),
  };
}
