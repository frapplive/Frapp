import { emailFooter, type EmailContent } from '../layout/email-layout';

/**
 * Supabase Auth's two emails, in the API's layout (#6566), so every email
 * Frapp sends has one look. GoTrue sends them, not the API, from static
 * files: `supabase/templates/magic-link.html` and `confirmation.html` are
 * this layout drawn with GoTrue's `{{ .Token }}` as the code, written by
 * `npm run email:preview -w apps/api -- --write-supabase` and held equal to
 * it by `supabase-auth.email.spec.ts`. The hosted projects get the same
 * files pasted (`docs/ops/deployment/supabase.md` § Auth email templates).
 *
 * A code and no link (#6134): nothing in either body may make a link, which
 * Staging conformance and Production Auth conformance check daily.
 */

/** GoTrue's placeholder for the 6-digit code. */
const TOKEN = '{{ .Token }}';

/** Each template by its file name in `supabase/templates/`. */
export const SUPABASE_AUTH_EMAILS: Record<
  'magic-link' | 'confirmation',
  EmailContent
> = {
  'magic-link': {
    subject: 'Sign in to Frapp',
    heading: 'Sign in to Frapp',
    blocks: [
      { kind: 'code', lead: 'Your code is', code: TOKEN },
      {
        kind: 'line',
        text: 'Enter it where you asked for it. It expires soon.',
      },
      {
        kind: 'note',
        text: 'If you did not ask to sign in, you can ignore this email.',
      },
    ],
    footer: emailFooter(null),
  },
  confirmation: {
    subject: 'Confirm your Frapp account',
    heading: 'Confirm your email',
    blocks: [
      { kind: 'code', lead: 'Your code is', code: TOKEN },
      {
        kind: 'line',
        text: 'Enter it where you created your account to finish setting it up. It expires soon.',
      },
      {
        kind: 'note',
        text: 'If you did not create a Frapp account, you can ignore this email.',
      },
    ],
    footer: emailFooter(null),
  },
};
