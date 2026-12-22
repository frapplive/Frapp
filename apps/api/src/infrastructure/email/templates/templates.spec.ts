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
      bidEmail(bid, {
        width: 432,
        height: 313,
        counts: { home: 30, total: 47, yours: 'seat' },
      }),
    );
    expect(pictured.text.split('\n\n')[1]).toBe(
      "Northfield's house: 30 of 47 are home, and a room waiting for you in the Spring 2027 class.",
    );
    expect(pictured.html).toContain('src="cid:house"');
    expect(renderEmail(bidEmail(bid, null)).html).not.toContain('cid:');
  });

  // Words unchanged from before the new look (#6566), each pinned in full
  // through its plain-text part, the footer the one line added.
  it('keeps the interest form code in its words', () => {
    expect(
      renderEmail(
        interestFormCodeEmail({
          to,
          code: '318204',
          chapterName: 'Northfield',
          validMinutes: 10,
        }),
      ).text,
    ).toBe(
      [
        'Northfield',
        'Your code to check your email on the interest form: 318204',
        "It works for 10 minutes. If you didn't ask for it, you can ignore this email; nothing is sent to anyone until the code is typed on the form.",
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
  });

  it('keeps the interest form receipt in its words', () => {
    const content = interestFormReceiptEmail({
      to,
      chapterName: 'Northfield',
      formUrl: 'https://x/i',
      councilName: 'State IFC',
      withdrawUrl: 'https://x/w',
    });
    expect(content.subject).toBe("You're on Northfield's recruitment list");
    expect(renderEmail(content).text).toBe(
      [
        "You're on Northfield's list",
        'Northfield has your details and will be in touch about recruitment.',
        'Your name, email, class year and phone also went to State IFC, which keeps one recruitment list for your school.',
        'Withdraw or delete my info: https://x/w',
        'The form: https://x/i',
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
  });

  it('keeps the push-up notice in its words', () => {
    const content = interestFormPushedUpEmail({
      to,
      chapterName: 'Northfield',
      councilName: 'State IFC',
    });
    expect(content.subject).toBe('Your recruitment details went to State IFC');
    expect(renderEmail(content).text).toBe(
      [
        'Your details went to State IFC',
        'Northfield has joined State IFC on Frapp. As the form you filled in said, your name, email, class year and phone now also go to State IFC, which keeps one recruitment list for your school.',
        "The council sees how many chapters you've signed up with, and which one you join. Other chapters don't see that you signed up with Northfield.",
        'To withdraw or delete your recruitment information, use the "Withdraw or delete my info" link in the confirmation email Northfield\'s form sent you.',
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
  });

  it('reads a missing name in lower case mid-sentence', () => {
    const pushed = renderEmail(
      interestFormPushedUpEmail({ to, chapterName: '', councilName: '' }),
    ).text;
    expect(pushed).toMatch(/^Your details went to the council\n/);
    expect(pushed).toContain('signed up with the chapter.');
    expect(pushed).not.toMatch(/\S The (chapter|council)/);
    expect(
      renderEmail(
        interestFormReceiptEmail({
          to,
          chapterName: '',
          formUrl: 'https://x/i',
          councilName: null,
          withdrawUrl: 'https://x/w',
        }),
      ).text,
    ).toMatch(/^You're on the chapter's list\n/);
  });

  it('keeps the bid confirmation in its words', () => {
    const content = bidConfirmEmail({
      to,
      confirmUrl: 'https://x/c',
      chapterName: 'FIJI',
      recorderName: 'Chris',
      expiresInDays: 7,
    });
    expect(content.subject).toBe("Confirm you accepted FIJI's bid");
    expect(renderEmail(content).text).toBe(
      [
        'FIJI',
        "Chris from FIJI recorded that you accepted their bid. If that's right, confirm it with one tap. If it isn't, ignore this email and nothing changes.",
        'Confirm my acceptance: https://x/c',
        "The bid expires in 7 days if it isn't confirmed.",
        'Sent by Frapp for FIJI',
      ].join('\n\n'),
    );
  });
});
