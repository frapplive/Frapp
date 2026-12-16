import { renderEmail } from '../layout/email-layout';
import { bidConfirmEmail } from './bid-confirm.email';
import { bidEmail } from './bid.email';
import { interestFormCodeEmail } from './interest-form-code.email';
import { interestFormPushedUpEmail } from './interest-form-pushed-up.email';
import { interestFormReceiptEmail } from './interest-form-receipt.email';
import { inviteEmail } from './invite.email';
import { schoolCodeEmail } from './school-code.email';
import { waitlistJoinedEmail } from './waitlist.email';

const to = 'leo@example.edu';
const bid = {
  to,
  bidUrl: 'https://app.frapp.live/bid#t',
  chapterName: 'Northfield',
  firstName: 'Leo',
  className: 'Spring 2027',
  expiresAt: '2027-02-15T17:00:00.000Z',
  extenderFirstName: 'Dev',
};

/** Every email, with the chapter that sends it (null: none does). */
const emails = [
  [
    'invite',
    inviteEmail({
      to,
      joinUrl: 'https://x/join',
      role: null,
      validDays: 7,
      chapterName: 'Northfield',
    }),
    'Northfield',
  ],
  [
    'school code',
    schoolCodeEmail({
      to,
      code: '042917',
      schoolName: 'State University',
      validMinutes: 10,
    }),
    null,
  ],
  [
    'interest form code',
    interestFormCodeEmail({
      to,
      code: '318204',
      chapterName: 'Northfield',
      validMinutes: 10,
    }),
    'Northfield',
  ],
  [
    'interest form receipt',
    interestFormReceiptEmail({
      to,
      chapterName: 'Northfield',
      formUrl: 'https://x/i',
      councilName: null,
      withdrawUrl: 'https://x/w',
    }),
    'Northfield',
  ],
  [
    'pushed up',
    interestFormPushedUpEmail({
      to,
      chapterName: 'Northfield',
      councilName: 'State IFC',
    }),
    'Northfield',
  ],
  [
    'bid confirm',
    bidConfirmEmail({
      to,
      confirmUrl: 'https://x/c',
      chapterName: 'Northfield',
      recorderName: null,
      expiresInDays: null,
    }),
    'Northfield',
  ],
  ['bid', bidEmail(bid, null), 'Northfield'],
  ['waitlist', waitlistJoinedEmail({ to, foundingCount: 25 }), null],
] as const;

describe('the onboarding emails in the new look (#6566)', () => {
  it.each(emails)('%s ends with who sent it', (_, content, chapter) => {
    const { text } = renderEmail(content);
    expect(text.split('\n\n').at(-1)).toBe(
      chapter ? `Sent by Frapp for ${chapter}` : 'Sent by Frapp',
    );
  });

  it.each(emails)(
    '%s is drawn in the one layout, not the old wrapper',
    (_, content) => {
      const { html } = renderEmail(content);
      expect(html).toMatch(/^<!doctype html>/);
      expect(html).not.toContain('<div style="font-family');
    },
  );

  it.each(emails)('%s has no Greek letters and no emoji', (_, content) => {
    const { html, text } = renderEmail(content);
    expect(`${html}${text}`).not.toMatch(/[Ͱ-Ͽ\u{1F300}-\u{1FAFF}☀-➿]/u);
  });

  it('keeps the bid email in Paul’s words, with its picture first when there is one', () => {
    expect(renderEmail(bidEmail(bid, null)).text.split('\n\n')).toEqual([
      'Northfield',
      'Leo, the brothers you met at rush saved you a room in the Spring 2027 class.',
      'Open your bid: https://app.frapp.live/bid#t',
      'Open until February 15 · Dev',
      'This bid comes from the brothers of Northfield.',
      'Sent by Frapp for Northfield',
    ]);
    const pictured = renderEmail(
      bidEmail(bid, { width: 432, height: 400, rooms: 46 }),
    );
    expect(pictured.text.split('\n\n')[1]).toBe(
      "Northfield's house: 46 rooms, and a room waiting for you in the Spring 2027 class.",
    );
    expect(pictured.html).toContain('src="cid:house"');
    expect(renderEmail(bidEmail(bid, null)).html).not.toContain('cid:');
  });
});
