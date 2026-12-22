import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHAT_MESSAGE_COLUMNS } from './supabase-chat-message.repository';

const MIGRATIONS = join(__dirname, '../../../../../../supabase/migrations');

/** The body of `name` as the newest migration to create it left it. */
function latestFunction(name: string): string {
  const start = `create or replace function public.${name}(`;
  const bodies = readdirSync(MIGRATIONS)
    .sort()
    .map((file) => readFileSync(join(MIGRATIONS, file), 'utf8'))
    .filter((sql) => sql.includes(start));
  const sql = bodies.at(-1);
  if (!sql) throw new Error(`no migration creates ${name}`);
  const from = sql.indexOf(start);
  return sql.slice(from, sql.indexOf('$$;', from));
}

/**
 * `read_channel_open` writes the message columns out by hand, and its answer
 * is typed as whole messages, so a column missing there would reach a member
 * as an absent field with nothing failing.
 */
it('read_channel_open reads the columns CHAT_MESSAGE_COLUMNS names', () => {
  const list =
    /select\s+(cm\.id, cm\.channel_id,[\s\S]*?)\s+from chat_messages/.exec(
      latestFunction('read_channel_open'),
    )?.[1];
  expect(list?.split(',').map((column) => column.trim())).toEqual(
    CHAT_MESSAGE_COLUMNS.split(',').map((column) => `cm.${column.trim()}`),
  );
});
