import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderEmail } from '../layout/email-layout';
import { SUPABASE_AUTH_EMAILS } from './supabase-auth.email';

const TEMPLATES = resolve(__dirname, '../../../../../../supabase/templates');

/**
 * Supabase's two templates are this layout drawn with the code (#6566). That
 * they stay code-only is judged by the daily conformance check itself, on
 * these same files: `scripts/ci/__tests__/staging-conformance.test.mjs`.
 */
/** True when jest runs with `-u`, the switch that rewrites snapshots. */
function updatingSnapshots(): boolean {
  const state = expect.getState() as {
    snapshotState?: { _updateSnapshot?: string };
  };
  return state.snapshotState?._updateSnapshot === 'all';
}

describe('Supabase Auth emails in the new look (#6566)', () => {
  it.each(Object.entries(SUPABASE_AUTH_EMAILS))(
    'supabase/templates/%s.html is the layout drawn with the code',
    (name, content) => {
      const path = resolve(TEMPLATES, `${name}.html`);
      const drawn = `${renderEmail(content).html}\n`;
      // Rewrite both files with: npm run test -w apps/api -- supabase-auth -u
      // A new key in SUPABASE_AUTH_EMAILS gets its file written here too.
      if (
        updatingSnapshots() &&
        (!existsSync(path) || readFileSync(path, 'utf8') !== drawn)
      ) {
        writeFileSync(path, drawn);
      }
      const file = readFileSync(path, 'utf8');
      expect(file).toBe(drawn);
      expect(file).toContain('{{ .Token }}');
    },
  );
});
