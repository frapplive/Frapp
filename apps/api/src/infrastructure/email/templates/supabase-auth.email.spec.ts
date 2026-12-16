import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderEmail } from '../layout/email-layout';
import { SUPABASE_AUTH_EMAILS } from './supabase-auth.email';

/** What `scripts/ci/staging-conformance.mjs` judges a code-only body by. */
const AUTH_EMAIL_CODE = /\{\{\s*\.Token\s*\}\}/;
const AUTH_EMAIL_LINK =
  /ConfirmationURL|TokenHash|RedirectTo|SiteURL|href\s*=|https?:\/\//i;

const TEMPLATES = resolve(__dirname, '../../../../../../supabase/templates');

describe('Supabase Auth emails in the new look (#6566)', () => {
  it.each(Object.entries(SUPABASE_AUTH_EMAILS))(
    'supabase/templates/%s.html is the layout drawn with the code',
    (name, content) => {
      const file = readFileSync(resolve(TEMPLATES, `${name}.html`), 'utf8');
      // Rewrite with: npm run email:preview -w apps/api -- --write-supabase
      expect(file).toBe(`${renderEmail(content).html}\n`);
    },
  );

  it.each(Object.entries(SUPABASE_AUTH_EMAILS))(
    '%s prints the code, makes no link and never says Signet (#6134)',
    (_, content) => {
      const { html } = renderEmail(content);
      expect(html).toMatch(AUTH_EMAIL_CODE);
      expect(html).not.toMatch(AUTH_EMAIL_LINK);
      expect(html).not.toContain('Signet');
    },
  );
});
