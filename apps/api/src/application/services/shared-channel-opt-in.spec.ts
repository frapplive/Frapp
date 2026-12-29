import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Who may open a conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`). Everywhere else one is not
 * found, so a line here is a promise: the code reads the person's blocks from
 * every chapter (`ChatBlockService.blockedIn`), keeps to what came after their
 * place in it, and takes the council's id from the channel, never from the
 * caller. Add yours with the spec that proves it.
 */
const OPTED_IN = [
  'application/services/chat-report.service.ts',
  'application/services/person-block.service.ts',
  'application/services/shared-conversation.service.ts',
];

const SRC = join(__dirname, '../..');

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /(?<!\.spec)\.ts$/.test(entry.name) ? [path] : [];
  });
}

it('only these files open a conversation between chapters', () => {
  const found = sources(SRC)
    .filter((path) => /\bbetween:\s*true\b/.test(readFileSync(path, 'utf8')))
    .map((path) => relative(SRC, path));
  expect(found.sort()).toEqual([...OPTED_IN].sort());
});
