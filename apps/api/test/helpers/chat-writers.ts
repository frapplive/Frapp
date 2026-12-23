/**
 * The chat services that write: each can send, change or delete a message, or
 * move what a member has read. Asking a question must do none of that
 * (`spec/behavior/ai.md` § Asking from a channel), so the specs over Ask's
 * files refuse an import of any of them. `chat-channel-list.service` and
 * `chat-message-read.service` only read, so they are not here.
 *
 * `ask-posts-nothing.spec.ts` fails when a name here has no file: a pattern
 * for a file that was renamed or split matches nothing and guards nothing.
 */
export const CHAT_WRITER_FILES = [
  'chat-card.service',
  'chat-channel.service',
  'chat-conversation.service',
  'chat-edit.service',
  'chat-form.service',
  'chat-forward.service',
  'chat-mark.service',
  'chat-reaction.service',
  'chat-read-state.service',
  'chat-send.service',
  'chat-thread.service',
] as const;

/** Matches the end of an import of one of them. */
export const CHAT_WRITER_IMPORTS = CHAT_WRITER_FILES.map(
  (name) => new RegExp(`/${name.replace('.', '\\.')}'`),
);
