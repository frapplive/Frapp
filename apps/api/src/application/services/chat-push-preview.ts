import {
  plainRecordMentions,
  withoutObjectReplacement,
  withoutTitleMarkers,
} from '@repo/validation';

/** What a reader who may see an event reads where a message mentions it. */
export interface EventMentionWord {
  /** Its name, inside other words. */
  name: string;
  /** Its whole line (`eventLine`), when the mention is all the text there is. */
  line: string;
}

/**
 * The events one reader may see, by lower-case id (`ChatEventNamesService`).
 * One that isn't here reads "an event".
 */
export type EventMentionWords = ReadonlyMap<string, EventMentionWord>;

/**
 * `content` with the records it mentions in words, for one reader: an event in
 * `events` by its name, and every other record as "a task", "an event" or "a
 * document" (#6485, #6843), so nobody is told the name of one they can't open.
 */
export function withMentionsRead(
  content: string,
  events?: EventMentionWords,
): string {
  return plainRecordMentions(
    content,
    ownMentionOrigins(),
    ({ kind, id }, alone) => {
      const event = kind === 'event' ? events?.get(id) : undefined;
      return alone ? event?.line : event?.name;
    },
  );
}

/**
 * The body of a single chat push: the first 200 characters of the message, or,
 * for a message with no text (a photo or file sent on its own), what was sent.
 * Those used to push an empty body under the sender's name (#3846). The cut is
 * by code point, so it never splits an emoji into a broken character.
 *
 * The push worker writes it into each recipient's in-app row, and an edit
 * rewrites those rows with it (#4418), so the two stay one rule.
 */
export function chatPushPreview(
  row: {
    content?: string | null;
    metadata?: Record<string, unknown> | null;
    forwarded_from?: ChatPushForwardedCopy | null;
  },
  options: {
    withholdForwarded?: boolean;
    /** The mentioned events this reader may see; without it, none is named. */
    events?: EventMentionWords;
  } = {},
): string {
  // U+FFFC drawn as an "OBJ" box on the lock screen and in the list (#4346).
  // `ChatSendService` cleans what it saves; this covers a row written any other way.
  // A title's `#`s (#6415) are formatting, not words, as a client preview reads it.
  const text = plain(row.content ?? '', options.events);
  if (text) return cut(text);
  // A forward with no comment (#4864) previews the copy. A recipient who
  // blocked the original's author (`withholdForwarded`), or a copy whose
  // original was deleted, reads only that something was forwarded.
  const copy = row.forwarded_from;
  if (copy && typeof copy === 'object') {
    if (options.withholdForwarded || copy.deleted === true) {
      return 'Forwarded a message';
    }
    const quoted = plain(
      typeof copy.content === 'string' ? copy.content : '',
      options.events,
    );
    if (quoted) return cut(`Forwarded: ${quoted}`);
    if (copy.gif && typeof copy.gif === 'object') return 'Forwarded a GIF';
    return 'Forwarded a message';
  }
  // A GIF message (#4631) is the GIF, with no text of its own.
  const gif = row.metadata?.gif;
  if (gif && typeof gif === 'object') return 'Sent a GIF';
  const raw = Number(row.metadata?.attachment_count);
  const count = Number.isInteger(raw) && raw > 0 ? raw : 0;
  if (count === 1) return 'Sent an attachment';
  if (count > 1) return `Sent ${count} attachments`;
  return 'Sent a message';
}

/** What the preview reads of a forward's copy; loose, since a Realtime row is untyped. */
export interface ChatPushForwardedCopy {
  content?: unknown;
  gif?: unknown;
  deleted?: unknown;
}

/**
 * The dashboard origins a record mention is read on besides production's
 * (#7609): `APP_URL`, read from the environment as the check-in link reads it
 * (`attendance.service.ts`), so on staging a staging dashboard's address
 * reads "a document" in a push and reminds about a task as a production
 * token does. Unset: production's alone.
 */
export function ownMentionOrigins(): string[] {
  const own = process.env.APP_URL?.trim();
  return own ? [own] : [];
}

/** A body as the push shows it: no object boxes, no title markers, trimmed. */
function plain(content: string, events?: EventMentionWords): string {
  // Markers first, so a `#` that starts an event's name is kept.
  return withMentionsRead(
    withoutTitleMarkers(withoutObjectReplacement(content)),
    events,
  ).trim();
}

/** The first 200 code points, so an emoji is never split. */
function cut(text: string): string {
  return Array.from(text).slice(0, 200).join('');
}

/**
 * The iOS stack a chat push joins (`PushPayload.threadId`): one per channel,
 * which for a DM is one per person. Shared by the push worker and reaction
 * notifications (#7559), so reading a conversation clears both.
 */
export function chatPushThreadId(channelId: string): string {
  return `chat:${channelId}`;
}
