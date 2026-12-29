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
  // Opens nothing: the mark its notifications carry in their `data`.
  'application/services/between-chapters-notice.ts',
  'application/services/chat-attachment.service.ts',
  'application/services/chat-conversation.service.ts',
  'application/services/chat-edit.service.ts',
  'application/services/chat-message-read.service.ts',
  'application/services/chat-notification-preference.service.ts',
  'application/services/chat-reaction.service.ts',
  'application/services/chat-read-state.service.ts',
  'application/services/chat-report.service.ts',
  'application/services/chat-thread.service.ts',
  'application/services/gif.service.ts',
  'application/services/person-block.service.ts',
  'application/services/poll.service.ts',
  'application/services/shared-conversation.service.ts',
  // The send itself (`ChatSendService`), which every other caller makes
  // without it.
  'interface/controllers/chat.controller.ts',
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
