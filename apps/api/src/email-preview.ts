import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bidHouseInput } from '@repo/validation/bid-house';
import type { AnonymousHouse } from '@repo/validation/house-layout';
import { drawHousePicture } from './infrastructure/email/house/house-picture';
import {
  EMAIL_CONTENT_WIDTH,
  renderEmail,
  type EmailContent,
} from './infrastructure/email/layout/email-layout';
import { bidConfirmEmail } from './infrastructure/email/templates/bid-confirm.email';
import {
  BID_HOUSE_CONTENT_ID,
  BID_PICTURE_MAX_HEIGHT,
  bidEmail,
} from './infrastructure/email/templates/bid.email';
import { interestFormCodeEmail } from './infrastructure/email/templates/interest-form-code.email';
import { interestFormPushedUpEmail } from './infrastructure/email/templates/interest-form-pushed-up.email';
import { interestFormReceiptEmail } from './infrastructure/email/templates/interest-form-receipt.email';
import { inviteEmail } from './infrastructure/email/templates/invite.email';
import { schoolCodeEmail } from './infrastructure/email/templates/school-code.email';
import { SUPABASE_AUTH_EMAILS } from './infrastructure/email/templates/supabase-auth.email';
import { waitlistJoinedEmail } from './infrastructure/email/templates/waitlist.email';

/**
 * Writes every email the API sends to HTML files, with made-up people at
 * the boards' made-up chapter (Northfield, State University), so the new
 * look can be opened in a browser and screenshotted without sending
 * anything (#6566). The bid email's picture is drawn for real and put in
 * the page in place of its `cid:` link; `house.png` is written beside it.
 *
 *   npm run email:preview -w apps/api -- [out-dir]
 *
 * With `--write-supabase` it instead rewrites Supabase Auth's two templates
 * in `supabase/templates/` from the same layout (`supabase-auth.email.ts`).
 */

const SUPABASE_TEMPLATES = resolve(__dirname, '../../../supabase/templates');

function writeSupabaseTemplates(): void {
  for (const [name, content] of Object.entries(SUPABASE_AUTH_EMAILS)) {
    writeFileSync(
      join(SUPABASE_TEMPLATES, `${name}.html`),
      `${renderEmail(content).html}\n`,
    );
  }
  console.log(`Wrote Supabase's templates to ${SUPABASE_TEMPLATES}`);
}

const CLASSES = [
  'Spring 2024',
  'Fall 2024',
  'Spring 2025',
  'Fall 2025',
  'Spring 2026',
  'Fall 2026',
].map((name, index) => ({ id: `class-${index}`, name }));

const LETTERS = 'ABCDEFGHJKLMNPRSTW';

/** A made-up house: six classes of five to seven, initials only. */
function northfield(): AnonymousHouse {
  const members = CLASSES.flatMap((klass, classIndex) =>
    Array.from({ length: 5 + (classIndex % 3) }, (_, index) => ({
      id: `member-${classIndex}-${index}`,
      initials:
        LETTERS[(classIndex * 7 + index * 3) % LETTERS.length] +
        LETTERS[(classIndex * 5 + index * 11) % LETTERS.length],
      avatar_url: null,
      pledge_class_id: klass.id,
      joined_at: '2026-01-01T00:00:00.000Z',
    })),
  );
  return { classes: CLASSES, members, invited_pending: 3 };
}

async function main(): Promise<void> {
  if (process.argv.includes('--write-supabase')) {
    writeSupabaseTemplates();
    return;
  }
  const out = resolve(process.argv[2] ?? join(tmpdir(), 'frapp-email-preview'));
  mkdirSync(out, { recursive: true });

  const house = bidHouseInput({
    house: northfield(),
    class: { id: 'class-new', name: 'Spring 2027' },
    class_yes: 2,
    class_out: 4,
  });
  const picture = await drawHousePicture({
    house,
    marks: ['N'],
    accent: { primary: '#8b93ff', onPrimary: '#0b0a0d' },
    maxWidth: EMAIL_CONTENT_WIDTH,
    maxHeight: BID_PICTURE_MAX_HEIGHT,
  });
  writeFileSync(join(out, 'house.png'), picture.png);

  const to = 'leo@example.edu';
  const chapterName = 'Northfield';
  const emails: Record<string, EmailContent> = {
    invite: inviteEmail({
      to,
      joinUrl: 'https://app.frapp.live/join?token=example',
      role: 'New member',
      validDays: 7,
      chapterName,
      inviterName: 'Dev Patel',
    }),
    'school-code': schoolCodeEmail({
      to,
      code: '042917',
      schoolName: 'State University',
      validMinutes: 10,
    }),
    'interest-form-code': interestFormCodeEmail({
      to,
      code: '318204',
      chapterName,
      validMinutes: 10,
    }),
    'interest-form-receipt': interestFormReceiptEmail({
      to,
      chapterName,
      formUrl: 'https://frapp.live/i/northfield',
      councilName: 'State University IFC',
      withdrawUrl: 'https://frapp.live/withdraw#example',
    }),
    'interest-form-pushed-up': interestFormPushedUpEmail({
      to,
      chapterName,
      councilName: 'State University IFC',
    }),
    'bid-confirm': bidConfirmEmail({
      to,
      confirmUrl: 'https://app.frapp.live/recruitment/confirm#example',
      chapterName,
      recorderName: 'Dev Patel',
      expiresInDays: 7,
    }),
    bid: bidEmail(
      {
        to,
        bidUrl: 'https://app.frapp.live/bid#example',
        chapterName,
        firstName: 'Leo',
        className: 'Spring 2027',
        expiresAt: '2027-02-15T17:00:00.000Z',
        extenderFirstName: 'Dev',
      },
      picture,
    ),
    'bid-no-picture': bidEmail(
      {
        to,
        bidUrl: 'https://app.frapp.live/bid#example',
        chapterName,
        firstName: 'Leo',
        className: 'Spring 2027',
        expiresAt: '2027-02-15T17:00:00.000Z',
        extenderFirstName: 'Dev',
      },
      null,
    ),
    waitlist: waitlistJoinedEmail({ to, foundingCount: 25 }),
    ...Object.fromEntries(
      Object.entries(SUPABASE_AUTH_EMAILS).map(([name, content]) => [
        `supabase-${name}`,
        content,
      ]),
    ),
  };

  const dataUri = `data:image/png;base64,${picture.png.toString('base64')}`;
  for (const [name, content] of Object.entries(emails)) {
    const { html, text } = renderEmail(content);
    writeFileSync(
      join(out, `${name}.html`),
      html.replace(`cid:${BID_HOUSE_CONTENT_ID}`, dataUri),
    );
    writeFileSync(join(out, `${name}.txt`), `${content.subject}\n\n${text}\n`);
  }
  console.log(`Wrote ${Object.keys(emails).length} emails to ${out}`);
}

void main();
