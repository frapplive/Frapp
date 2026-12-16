import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderEmail } from '../layout/email-layout';
import { SUPABASE_AUTH_EMAILS } from './supabase-auth.email';

const TEMPLATES = resolve(__dirname, '../../../../../../supabase/templates');

/**
 * Supabase's two templates are this layout drawn with the code (#6566). That
 * they stay code-only is judged by the daily conformance check itself, on
 * these same files: `scripts/ci/__tests__/staging-conformance.test.mjs`.
 */
describe('Supabase Auth emails in the new look (#6566)', () => {
  it.each(Object.entries(SUPABASE_AUTH_EMAILS))(
    'supabase/templates/%s.html is the layout drawn with the code',
    (name, content) => {
      const file = readFileSync(resolve(TEMPLATES, `${name}.html`), 'utf8');
      // Rewrite with: npm run email:preview -w apps/api -- --write-supabase
      expect(file).toBe(`${renderEmail(content).html}\n`);
      expect(file).toContain('{{ .Token }}');
    },
  );
});
