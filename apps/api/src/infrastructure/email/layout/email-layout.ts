import { EMAIL_DARK, EMAIL_LIGHT } from '@repo/validation';

/**
 * Every email the API sends, in the new look (Cutover 4.8, #6566): one
 * layout, so the eight emails can't drift apart again the way their eight
 * copy-pasted `<div>`s did.
 *
 * An email is described once, as a heading and a list of blocks, and drawn
 * twice from that: as HTML and as the plain-text part, so the two always say
 * the same thing.
 *
 * What a mail app allows decides the shape:
 *
 * - Tables and inline styles, 480px wide. Gmail and Outlook drop or ignore
 *   much of a `<style>` block, so nothing depends on one.
 * - The inline styles are the daylight look (`EMAIL_LIGHT`), which is what
 *   Gmail and Outlook show, and survives their dark modes inverting it.
 *   Apple Mail and iOS Mail honour the `<style>` block's
 *   `prefers-color-scheme: dark`, which switches to the app's own dark look
 *   (`EMAIL_DARK`, pinned to the tokens).
 * - The one button is a link styled as a button, with a VML shape inside an
 *   Outlook-only comment, because Outlook on Windows draws HTML with Word and
 *   would lose the button's padding and corners.
 * - The fonts are the system's: a mail app loads none of ours.
 */

/** One piece of an email's body, in the order it reads. */
type EmailBlock =
  /** A paragraph of the body. */
  | { kind: 'line'; text: string }
  /** A one-time code, large enough to read off a phone, after the line that says what it's for. */
  | { kind: 'code'; lead: string; code: string }
  /** What there is to know, one line each: "Started by  Jordan Reyes". */
  | { kind: 'facts'; rows: { label: string; value: string }[] }
  /** The email's one button. */
  | { kind: 'button'; label: string; url: string }
  /** A link in the body, as its own paragraph ("Withdraw or delete my info"). */
  | { kind: 'link'; label: string; url: string }
  /** A small, quiet line: when a code stops working, who a bid comes from. */
  | { kind: 'note'; text: string }
  /** A small line that ends in an address shown in full ("The form: …"). */
  | { kind: 'noteLink'; lead: string; url: string }
  /**
   * A picture attached to the email (`cid:`), with the words a mail app
   * shows when it shows no images. The plain-text part carries the words.
   */
  | {
      kind: 'image';
      contentId: string;
      width: number;
      height: number;
      alt: string;
    };

export type EmailContent = {
  /** The subject, also the HTML's `<title>`. */
  subject: string;
  /** The largest line: the chapter, the school, or what happened. */
  heading: string;
  blocks: EmailBlock[];
  /** Under the email, outside it: "Sent by Frapp for Northfield". */
  footer: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

/** The body's width, and the content's inside its padding. */
const EMAIL_WIDTH = 480;
const PAD = 24;
export const EMAIL_CONTENT_WIDTH = EMAIL_WIDTH - PAD * 2;

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * "Sent by Frapp for Northfield", or "Sent by Frapp" for an email no chapter
 * sends (a school code, the waitlist). The words Paul approved with the plan
 * for #6566 (2026-12-16).
 */
export function emailFooter(chapter: string | null): string {
  return chapter ? `Sent by Frapp for ${chapter}` : 'Sent by Frapp';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Names in an email are typed by someone else (an inviter, a chapter), and
 * the email goes out from Frapp's own address, so each is clipped: long
 * enough for any real chapter or person, too short to carry a paragraph of
 * someone else's text.
 */
const MAX_NAME_IN_EMAIL = 60;

export function clipName(value: string | null | undefined): string | null {
  const name = value?.replace(/\s+/g, ' ').trim();
  if (!name) return null;
  return name.length > MAX_NAME_IN_EMAIL
    ? `${name.slice(0, MAX_NAME_IN_EMAIL - 1).trimEnd()}…`
    : name;
}

const L = EMAIL_LIGHT;
const D = EMAIL_DARK;

/**
 * The dark look, for the mail apps that read it. Each rule is `!important`
 * because it has to beat the inline daylight style on the same element.
 */
const DARK_STYLE =
  `:root{color-scheme:light dark;supported-color-schemes:light dark}` +
  `@media (prefers-color-scheme:dark){` +
  `.fr-ground{background:${D.ground}!important}` +
  `.fr-pane{background:${D.pane}!important;border-color:${D.line}!important}` +
  `.fr-text{color:${D.text}!important}` +
  `.fr-muted{color:${D.textMuted}!important}` +
  `.fr-faint{color:${D.textFaint}!important}` +
  `.fr-link{color:${D.text}!important}` +
  `.fr-button{background:${D.text}!important;color:${D.ground}!important}` +
  `}`;

function blockHtml(block: EmailBlock): string {
  switch (block.kind) {
    case 'line':
      return `<p class="fr-text" style="margin:0 0 16px;font-size:16px;line-height:24px;color:${L.text}">${escapeHtml(block.text)}</p>`;
    case 'code':
      return (
        `<p class="fr-text" style="margin:0 0 12px;font-size:16px;line-height:24px;color:${L.text}">${escapeHtml(block.lead)}</p>` +
        `<p class="fr-text" style="margin:0 0 24px;font-size:32px;line-height:40px;font-weight:700;letter-spacing:6px;color:${L.text}">${escapeHtml(block.code)}</p>`
      );
    case 'facts':
      return (
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px">` +
        block.rows
          .map(
            (row) =>
              `<tr><td class="fr-muted" valign="top" style="padding:6px 16px 6px 0;font-size:14px;line-height:20px;white-space:nowrap;color:${L.textMuted}">${escapeHtml(row.label)}</td>` +
              `<td class="fr-text" valign="top" width="100%" style="padding:6px 0;font-size:14px;line-height:20px;word-break:break-word;color:${L.text}">${escapeHtml(row.value)}</td></tr>`,
          )
          .join('') +
        `</table>`
      );
    case 'button':
      return buttonHtml(block.label, block.url);
    case 'link':
      return `<p style="margin:0 0 16px;font-size:16px;line-height:24px"><a class="fr-link" href="${escapeHtml(block.url)}" style="color:${L.text};text-decoration:underline">${escapeHtml(block.label)}</a></p>`;
    case 'note':
      return `<p class="fr-muted" style="margin:0 0 12px;font-size:13px;line-height:20px;color:${L.textMuted}">${escapeHtml(block.text)}</p>`;
    case 'noteLink':
      return `<p class="fr-muted" style="margin:0 0 12px;font-size:13px;line-height:20px;color:${L.textMuted}">${escapeHtml(block.lead)} <a class="fr-link" href="${escapeHtml(block.url)}" style="color:${L.textMuted};text-decoration:underline">${escapeHtml(block.url)}</a></p>`;
    case 'image':
      // The alt text's own style is what a mail app that blocks images
      // draws: light on the picture's own dark ground, so it reads either way.
      // Centred, for a house narrower than the email.
      return (
        `<p align="center" style="margin:0 0 20px;text-align:center">` +
        `<img src="cid:${escapeHtml(block.contentId)}" width="${block.width}" height="${block.height}" alt="${escapeHtml(block.alt)}" ` +
        `style="display:block;margin:0 auto;width:100%;max-width:${block.width}px;height:auto;border:0;border-radius:16px;background:${D.ground};color:${D.textMuted};font-family:${FONT};font-size:13px;line-height:20px">` +
        `</p>`
      );
  }
}

/**
 * The one button: a link drawn as a button, and for Outlook on Windows the
 * same button as a VML shape, which only Outlook reads (`<!--[if mso]>`).
 */
function buttonHtml(label: string, url: string): string {
  const href = escapeHtml(url);
  const text = escapeHtml(label);
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 12px"><tr><td>` +
    `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:48px;v-text-anchor:middle;width:${EMAIL_CONTENT_WIDTH}px" arcsize="25%" stroke="f" fillcolor="${L.text}"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold">${text}</center></v:roundrect><![endif]-->` +
    `<!--[if !mso]><!-->` +
    `<a class="fr-button" href="${href}" style="display:block;background:${L.text};color:#ffffff;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;text-align:center;text-decoration:none;padding:14px 20px;border-radius:12px">${text}</a>` +
    `<!--<![endif]-->` +
    `</td></tr></table>`
  );
}

function blockText(block: EmailBlock): string {
  switch (block.kind) {
    case 'line':
    case 'note':
      return block.text;
    case 'code':
      return `${block.lead} ${block.code}`;
    case 'facts':
      return block.rows.map((row) => `${row.label}: ${row.value}`).join('\n');
    case 'button':
    case 'link':
      return `${block.label}: ${block.url}`;
    case 'noteLink':
      return `${block.lead} ${block.url}`;
    case 'image':
      return block.alt;
  }
}

/** The email, as HTML and as plain text, from one description. */
export function renderEmail(content: EmailContent): RenderedEmail {
  const html =
    `<!doctype html><html lang="en"><head>` +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark">` +
    `<meta name="supported-color-schemes" content="light dark">` +
    `<title>${escapeHtml(content.subject)}</title>` +
    `<style>${DARK_STYLE}</style>` +
    `</head>` +
    `<body class="fr-ground" style="margin:0;padding:0;background:${L.ground};font-family:${FONT}">` +
    `<table role="presentation" class="fr-ground" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${L.ground}" style="background:${L.ground}"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" class="fr-pane" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${L.pane}" style="max-width:${EMAIL_WIDTH}px;background:${L.pane};border:1px solid ${L.line};border-radius:16px"><tr><td style="padding:28px ${PAD}px 16px;font-family:${FONT}">` +
    `<p class="fr-muted" style="margin:0 0 4px;font-size:13px;line-height:18px;color:${L.textMuted}">Frapp</p>` +
    `<h1 class="fr-text" style="margin:0 0 16px;font-size:24px;line-height:30px;font-weight:700;color:${L.text}">${escapeHtml(content.heading)}</h1>` +
    content.blocks.map(blockHtml).join('') +
    `</td></tr></table>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:${EMAIL_WIDTH}px"><tr><td align="center" class="fr-faint" style="padding:16px ${PAD}px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${L.textFaint}">${escapeHtml(content.footer)}</td></tr></table>` +
    `</td></tr></table>` +
    `</body></html>`;
  const text = [
    content.heading,
    ...content.blocks.map(blockText),
    content.footer,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { subject: content.subject, html, text };
}
