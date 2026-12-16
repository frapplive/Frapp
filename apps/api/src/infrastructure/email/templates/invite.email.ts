import type { SendInviteEmailParams } from '#domain/adapters/email.interface';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/**
 * "You're invited to join Phi Gamma Delta Tau Nu on Frapp". The subject
 * leaves the inviter out: their display name is free text, and the subject
 * line is what a phishing attempt would borrow.
 */
function inviteSubject(params: SendInviteEmailParams): string {
  return `You're invited to join ${clipName(params.chapterName) ?? 'a chapter'} on Frapp`;
}

/**
 * "Paul Carlson invited you to join on Frapp as Pledge." The chapter is the
 * heading above it, so the line names who sent it, the product and the role,
 * leaving out the sender when unknown and the role for the Everyone role,
 * which is not a role at all. Both parts carry it, so even the plain-text
 * part says what the invite is for (ADR-25).
 */
function inviteLine(params: SendInviteEmailParams): string {
  const inviter = clipName(params.inviterName);
  const role = clipName(params.role);
  const who = inviter
    ? `${inviter} invited you to join`
    : "You've been invited to join";
  return role ? `${who} on Frapp as ${role}.` : `${who} on Frapp.`;
}

/** "The invite works once, for 7 days. If you weren't expecting it, …" */
function inviteFootnote(params: SendInviteEmailParams): string {
  const days = params.validDays === 1 ? '1 day' : `${params.validDays} days`;
  return `The invite works once, for ${days}. If you weren't expecting it, you can ignore this email.`;
}

/**
 * Chapter first, one button, and no raw link: the link is the button's, so
 * the body has nothing to copy by mistake and nothing to mistake for the
 * button (#5628). The plain-text part, for mail apps that show no HTML,
 * carries the link itself.
 */
export function inviteEmail(params: SendInviteEmailParams): EmailContent {
  const chapter = clipName(params.chapterName);
  return {
    subject: inviteSubject(params),
    heading: chapter ?? 'Your chapter',
    blocks: [
      { kind: 'line', text: inviteLine(params) },
      { kind: 'button', label: 'Open the invite', url: params.joinUrl },
      { kind: 'note', text: inviteFootnote(params) },
    ],
    footer: emailFooter(chapter),
  };
}
