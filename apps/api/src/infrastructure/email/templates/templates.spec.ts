import type { CouncilReviewFacts } from '#domain/entities/council-review.entity';
import { councilAskEmail } from './council-ask.email';
import { councilChapterInviteEmail } from './council-chapter-invite.email';
import {
  councilDecisionEmail,
  councilWaitingEmail,
} from './council-review.email';
import { billingReminderEmail } from './billing-reminder.email';
import { renderEmail } from '../layout/email-layout';
import { interestFormCodeEmail } from './interest-form-code.email';
import { interestFormPushedUpEmail } from './interest-form-pushed-up.email';
import { councilFormReceiptEmail } from './council-form-receipt.email';
import { councilSchoolShareEmail } from './council-school-share.email';
import { interestFormReceiptEmail } from './interest-form-receipt.email';
import { inviteEmail } from './invite.email';
import { contactEmailCodeEmail } from './contact-email-code.email';
import { schoolCodeEmail } from './school-code.email';
import { sharedReportEmail } from './shared-report.email';
import { suggestionEmail } from './suggestion.email';
import { waitlistJoinedEmail } from './waitlist.email';

const to = 'leo@example.edu';
const schoolShare = {
  to: 'fsl@northfield.edu',
  councilName: 'Interfraternity Council',
  sharedBy: 'Jordan Reyes',
  pieces: ['numbers' as const, 'names' as const, 'joined' as const],
  pageUrl: 'https://app.frapp.live/school',
};

/** Every email, with the chapter that sends it (null: none does). */
const reviewUrl = 'https://app.frapp.live/council-review#tok';
const councilReview: CouncilReviewFacts = {
  council_id: 'council-1',
  council_name: 'Interfraternity Council',
  council_type: 'ifc',
  school_name: 'Northfield University',
  status: 'waiting',
  started_at: '2026-12-22T18:40:00Z',
  started_by_name: 'Jordan Reyes',
  started_by_email: 'jreyes@northfield.edu',
  adds_domain: null,
  started_title: 'President',
  reference: '@northfieldifc',
  proof: null,
  decided_at: null,
  decided_by_name: null,
  chapters_on_frapp: 3,
  invites_waiting: 21,
  other_councils: [],
};
const decision = {
  to,
  decision: 'approve' as const,
  councilName: 'Interfraternity Council',
  schoolName: 'Northfield University',
  invitesSent: 21,
  councilUrl: 'https://app.frapp.live',
};

const councilAsk = {
  to,
  askedBy: 'council' as const,
  councilName: 'Interfraternity Council',
  chapterName: 'Beta Theta Omega',
  asker: { name: 'Jordan Reyes', title: null, school_email: null },
  day: 'December 23',
  recruits: true,
  reminder: false,
  answerUrl: 'https://app.frapp.live',
};

const councilChapterInvite = {
  to,
  councilName: 'Interfraternity Council',
  chapterName: 'Beta Theta Omega',
  reminder: false,
  setUpUrl: 'https://app.frapp.live/join',
};

const emails = [
  [
    'billing reminder',
    billingReminderEmail({
      to,
      chapterName: 'Northfield Alpha',
      reminder: {
        kind: 'free_ending',
        on: '2027-08-31',
        due_on: '2027-08-18',
        whole_exec: false,
        last: false,
        plan: 'pro',
        interval: 'month',
        half_off: false,
        charge_on: null,
      },
      billingUrl: 'https://app.frapp.live/settings?tab=billing',
    }),
    'Northfield Alpha',
  ],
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
    'alumni email code',
    contactEmailCodeEmail({ to, code: '550123', validMinutes: 10 }),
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
    'council form receipt',
    councilFormReceiptEmail({
      to,
      councilName: 'Northfield',
      chapterNames: ['Alpha House'],
      formUrl: 'https://x/i',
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
  ['waitlist', waitlistJoinedEmail({ to, foundingCount: 25 }), null],
  [
    'council waiting',
    councilWaitingEmail({ review: councilReview, reviewUrl }),
    null,
  ],
  ['council approved', councilDecisionEmail(decision), null],
  ['council invite', councilAskEmail(councilAsk), null],
  [
    'council invite to a chapter not on Frapp',
    councilChapterInviteEmail(councilChapterInvite),
    'Interfraternity Council',
  ],
  ['council school share', councilSchoolShareEmail(schoolShare), null],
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
        'Your code to check your email: 318204',
        "It works for 10 minutes. If you didn't ask for it, you can ignore this email; nothing is sent to anyone until the code is typed on the form.",
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
  });

  it("keeps the council form's receipt in its words, with no chapters named when none were picked", () => {
    const params = {
      to,
      councilName: 'State IFC',
      chapterNames: ['Alpha House', 'Beta House'],
      formUrl: 'https://x/i',
      withdrawUrl: 'https://x/w',
    };
    const content = councilFormReceiptEmail(params);
    expect(content.subject).toBe("You're signed up with State IFC");
    expect(renderEmail(content).text).toBe(
      [
        "You're signed up",
        'State IFC has your details, and will be in touch about recruitment.',
        'Chapters: Alpha House, Beta House',
        'Change my chapters: https://x/i',
        'Withdraw or delete my info: https://x/w',
        'Sent by Frapp for State IFC',
      ].join('\n\n'),
    );
    const none = renderEmail(
      councilFormReceiptEmail({ ...params, chapterNames: [] }),
    ).text;
    expect(none).toContain('State IFC has your details');
    expect(none).not.toContain('Chapters:');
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
        'Your name, email, class year and phone also went to State IFC.',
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
        'Northfield has joined State IFC on Frapp, so your name, email, class year and phone now also go to State IFC.',
        'The council sees which chapters you picked and which one you join, and can share these details with staff at your school.',
        "You can withdraw or delete your answers from the link in Northfield's confirmation email.",
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
  });

  it('reads a missing name in lower case mid-sentence', () => {
    const pushed = renderEmail(
      interestFormPushedUpEmail({ to, chapterName: '', councilName: '' }),
    ).text;
    expect(pushed).toMatch(/^Your details went to the council\n/);
    expect(pushed).toContain(
      "from the link in the chapter's confirmation email.",
    );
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

  it('tells an officer who invited the chapter, and what joining shows (#8916)', () => {
    const { subject, text } = renderEmail(councilAskEmail(councilAsk));
    expect(subject).toBe('Interfraternity Council invited Beta Theta Omega');
    expect(text).toContain(
      'Jordan Reyes invited Beta Theta Omega on December 23.',
    );
    expect(text).toContain('Answer: https://app.frapp.live');
  });

  it('tells a council who asked, from which school email', () => {
    const { subject, text } = renderEmail(
      councilAskEmail({
        ...councilAsk,
        askedBy: 'chapter',
        asker: {
          name: 'Morgan Ellis',
          title: 'President',
          school_email: 'morgan@northfield.edu',
        },
      }),
    );
    expect(subject).toBe(
      'Beta Theta Omega asks to join Interfraternity Council',
    );
    expect(text).toContain(
      'Morgan Ellis, President asked on December 23 from morgan@northfield.edu.',
    );
  });

  it('says in the subject that a reminder still waits', () => {
    const { subject } = renderEmail(
      councilAskEmail({ ...councilAsk, reminder: true }),
    );
    expect(subject).toBe(
      'Interfraternity Council is waiting on Beta Theta Omega',
    );
  });

  it('tells the team what there is to check a council by (#8756)', () => {
    const { subject, text } = renderEmail(
      councilWaitingEmail({ review: councilReview, reviewUrl }),
    );
    expect(subject).toBe(
      'A new council is waiting: Interfraternity Council, Northfield University',
    );
    expect(text).toContain(
      [
        'Started by: Jordan Reyes, President',
        'School email: jreyes@northfield.edu',
        'To check: @northfieldifc',
        'Chapters on Frapp: 3',
      ].join('\n'),
    );
    expect(text).toContain(`Review: ${reviewUrl}`);
  });

  it('says which address approving adds, for a school with none (#8915)', () => {
    const { text } = renderEmail(
      councilWaitingEmail({
        review: { ...councilReview, adds_domain: 'northfield.edu' },
        reviewUrl,
      }),
    );
    expect(text).toContain('Approving adds: northfield.edu');
  });

  it('leads with what a council sent after Ask for more', () => {
    const { subject, text } = renderEmail(
      councilWaitingEmail({
        review: { ...councilReview, proof: 'advisor@northfield.edu' },
        reviewUrl,
      }),
    );
    expect(subject).toMatch(/^A council sent more: /);
    expect(text).toContain('Sent since: advisor@northfield.edu');
  });

  it('escapes what a council typed', () => {
    const { html } = renderEmail(
      councilWaitingEmail({
        review: { ...councilReview, reference: '<img src=x>' },
        reviewUrl,
      }),
    );
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).not.toContain('<img src=x>');
  });

  it('tells the person who started it the answer', () => {
    expect(renderEmail(councilDecisionEmail(decision)).text).toContain(
      'Interfraternity Council at Northfield University is ready. The 21 chapter invites you set up have gone out.',
    );
    expect(
      renderEmail(councilDecisionEmail({ ...decision, invitesSent: 1 })).text,
    ).toContain('The 1 chapter invite you set up has gone out.');
    expect(
      renderEmail(councilDecisionEmail({ ...decision, invitesSent: 0 })).text,
    ).not.toContain('gone out');
    const asked = renderEmail(
      councilDecisionEmail({ ...decision, decision: 'ask', invitesSent: 0 }),
    );
    expect(asked.subject).toBe("We couldn't confirm your council");
    expect(asked.text).toContain('is still pending. Send us');
  });

  it('tells the team what was suggested, by whom, and where (#8869)', () => {
    const url = 'https://app.frapp.live/suggestions?suggestion=s-1';
    const { subject, text } = renderEmail(
      suggestionEmail({
        url,
        mail: {
          kind: 'suggestion',
          id: 's-1',
          suggestion_id: 's-1',
          attempts: 1,
          title: 'Pin messages in a channel',
          text: 'Dates get buried.',
          reason: null,
          note: null,
          by: 'Jordan Reyes',
          chapter_id: 'chapter-1',
          chapter_name: 'Northfield',
        },
      }),
    );
    expect(subject).toBe('Suggestion: Pin messages in a channel');
    expect(text).toContain('Dates get buried.');
    expect(text).toContain('Jordan Reyes, Northfield');
    expect(text).toContain(url);
  });

  it('tells the team why a message between chapters was reported, and where to read it', () => {
    const url = 'https://app.frapp.live/team/reports';
    const { subject, text } = renderEmail(
      sharedReportEmail({ reason: 'self_harm', about: null, url }),
    );
    expect(subject).toBe('Reported message: self harm');
    expect(text).toContain(url);

    const about = (what: 'request' | 'declines') =>
      renderEmail(sharedReportEmail({ reason: 'spam', about: what, url }));
    expect(about('request').subject).toBe('Reported request: spam');
    expect(about('declines').subject).toBe(
      "5 of someone's last 10 requests were declined or blocked",
    );
    expect(about('declines').text).toContain(url);
  });

  it('gives the team a report with the words reported, though they are gone (#8869)', () => {
    const { subject, text } = renderEmail(
      suggestionEmail({
        url: 'https://app.frapp.live/suggestions',
        mail: {
          kind: 'report',
          id: 'r-1',
          suggestion_id: null,
          attempts: 1,
          title: null,
          text: 'Something unkind',
          reason: 'harassment',
          note: 'It names someone',
          by: 'Jordan Reyes',
          chapter_id: 'chapter-1',
          chapter_name: 'Northfield',
        },
      }),
    );
    expect(subject).toBe('Reported on the suggestions board: harassment');
    expect(text).toContain('Something unkind');
    expect(text).toContain('It names someone');
  });

  it('tells a school address who shared what, and which address opens it', () => {
    const { subject, text } = renderEmail(councilSchoolShareEmail(schoolShare));
    expect(subject).toBe('Interfraternity Council shared its page with you');
    expect(text).toContain(
      'Jordan Reyes added you. You can see numbers, names and who joined. Sign in with this address, fsl@northfield.edu.',
    );
    expect(text).toContain('Open: https://app.frapp.live/school');
  });
});

it('names the council, the chapter and the address an invite works for', () => {
  const first = councilChapterInviteEmail(councilChapterInvite);
  expect(first.subject).toBe(
    'Interfraternity Council invited Beta Theta Omega to join it on Frapp',
  );
  const { text } = renderEmail(first);
  expect(text).toContain(`Sign in with this address, ${to}.`);
  expect(text).toContain('https://app.frapp.live/join');
  expect(
    councilChapterInviteEmail({ ...councilChapterInvite, reminder: true })
      .subject,
  ).toBe('Interfraternity Council is waiting on Beta Theta Omega');
});
