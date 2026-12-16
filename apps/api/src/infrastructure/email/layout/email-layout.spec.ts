import { EMAIL_DARK, EMAIL_LIGHT } from '@repo/validation';
import {
  clipName,
  emailFooter,
  renderEmail,
  type EmailContent,
} from './email-layout';

const content: EmailContent = {
  subject: 'Northfield is offering you a bid',
  heading: 'Northfield <3',
  blocks: [
    {
      kind: 'image',
      contentId: 'house',
      width: 400,
      height: 300,
      alt: "Northfield's house",
    },
    { kind: 'line', text: 'A line & more' },
    { kind: 'code', lead: 'Your code:', code: '123456' },
    {
      kind: 'button',
      label: 'Open your bid',
      url: 'https://app.frapp.live/bid#a&b',
    },
    { kind: 'link', label: 'Withdraw', url: 'https://frapp.live/w' },
    { kind: 'note', text: 'A note' },
    { kind: 'noteLink', lead: 'The form:', url: 'https://frapp.live/i/x' },
  ],
  footer: 'Sent by Frapp for Northfield',
};

/** The HTML's words as a reader sees them: tags dropped, entities read. */
function words(html: string): string {
  return html
    .replace(/<head>[\s\S]*<\/head>/, '')
    .replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

describe('renderEmail (#6566)', () => {
  it('says the same thing in its plain-text part as in its HTML', () => {
    const { html, text } = renderEmail(content);
    expect(text).toBe(
      [
        'Northfield <3',
        "Northfield's house",
        'A line & more',
        'Your code: 123456',
        'Open your bid: https://app.frapp.live/bid#a&b',
        'Withdraw: https://frapp.live/w',
        'A note',
        'The form: https://frapp.live/i/x',
        'Sent by Frapp for Northfield',
      ].join('\n\n'),
    );
    const read = words(html);
    for (const part of [
      'Northfield <3',
      'A line & more',
      'Your code:',
      '123456',
      'Open your bid',
      'Withdraw',
      'A note',
      'The form:',
      'Sent by Frapp for Northfield',
    ]) {
      expect(read).toContain(part);
    }
    expect(html).toContain(`alt="Northfield's house"`);
  });

  it('escapes every word and address it is given', () => {
    const { html } = renderEmail(content);
    expect(html).toContain('Northfield &lt;3');
    expect(html).not.toContain('Northfield <3');
    expect(html).toContain('href="https://app.frapp.live/bid#a&amp;b"');
  });

  it('draws in daylight inline and in the dark look for mail apps that ask', () => {
    const { html } = renderEmail(content);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain(`background:${EMAIL_LIGHT.pane}`);
    expect(html).toMatch(
      new RegExp(
        `prefers-color-scheme:dark\\)\\{[^]*\\.fr-pane\\{background:${EMAIL_DARK.pane}!important`,
      ),
    );
  });

  it('gives Outlook its own button with the same link', () => {
    const { html } = renderEmail(content);
    const outlook = /<!--\[if mso\]>([\s\S]*?)<!\[endif\]-->/.exec(html)?.[1];
    expect(outlook).toContain('<v:roundrect');
    expect(outlook).toContain('href="https://app.frapp.live/bid#a&amp;b"');
    expect(outlook).toContain('Open your bid');
  });

  it('shows the picture inline by its content id, at its size', () => {
    const { html } = renderEmail(content);
    expect(html).toContain('src="cid:house" width="400" height="300"');
  });
});

describe('emailFooter', () => {
  it('names the chapter that sent it, or Frapp alone', () => {
    expect(emailFooter('Northfield')).toBe('Sent by Frapp for Northfield');
    expect(emailFooter(null)).toBe('Sent by Frapp');
  });
});

describe('clipName', () => {
  it('folds space and clips a long name', () => {
    expect(clipName('  North   field ')).toBe('North field');
    expect(clipName('')).toBeNull();
    expect(clipName('x'.repeat(80))).toHaveLength(60);
  });
});
