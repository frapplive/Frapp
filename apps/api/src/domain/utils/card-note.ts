import { withoutObjectReplacement } from '@repo/validation';
import { InvalidInputError } from '#domain/errors/domain-error';

/**
 * The note a member typed to go with a card they send (#7285 minutes, #8187
 * tasks, events and polls), as it is stored: cleaned of U+FFFC, the
 * placeholder a phone keyboard leaves (#4346), or `null` when nothing but
 * whitespace is left.
 *
 * A card sent with a note carries the note as its message's `content` and
 * `content_is_label: false` in its payload, and the note's `@` picks reach
 * people as a message's do. With no note, `content` is the server's own one
 * line about the card (what a build that can't draw the card shows instead)
 * and the payload says `content_is_label: true`, so a reader that draws the
 * card never shows that line above it as if someone had written it
 * (`cardNote` in `@repo/chat-core`).
 */
export function typedCardNote(
  content: string | null | undefined,
): string | null {
  const note = withoutObjectReplacement(content ?? '');
  return note.trim() === '' ? null : note;
}

/**
 * A create that sends a note (`content`) or its `@` picks names the channel
 * the card goes to (#8187): a note with no card to go with would be dropped
 * without a word, so it is a 400 instead.
 */
export function assertCardNoteHasChannel(input: {
  channel_id?: string | null;
  content?: string | null;
  mention_picks?: readonly unknown[] | null;
}): void {
  if (input.channel_id) return;
  if (input.content != null || input.mention_picks != null) {
    throw new InvalidInputError(
      'content and mention_picks go with channel_id: they are the note sent with the card',
    );
  }
}
