import {
  unlinkedCount,
  type CatchUpMessage,
  type WithheldMessage,
} from '#domain/utils/chat-catch-up';
import { chatLineKind } from '#domain/utils/corpus-chat';
import { parseLocalDate, zonedTimeToUtc } from '#domain/utils/zoned-time';
import { CHAT_MESSAGE_CONTENT_MAX_LENGTH } from '@repo/validation';
import {
  AGENT_RESULT_MAX_CHARS,
  AGENT_RESULT_MAX_SOURCES,
  type AgentEntity,
  type AgentSource,
  type AgentToolResult,
  type LeftOutMessage,
} from '../agent-tool';
import { nameInLine } from '../../ask-lines';

/**
 * What the conversation and record tools share (#4900): how a message
 * becomes a source, how the model's dates and ids are read, and the caps
 * every result is held to. `../agent-tool.ts` has the contract.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The most of one message a source carries. `oneLine` (`../../ask-lines.ts`)
 * cuts at 300, which fits a task title; an announcement or a plan typed into
 * a channel is longer, and a message cut there loses the part that was asked
 * about.
 */
const MESSAGE_TEXT_MAX = 1000;
/** After a message's words when there are more of them than its line has. */
const MESSAGE_CUT_MARK = '[cut short]';
/** The most of one file's name a line carries. */
export const FILE_NAME_MAX = 160;
/** The files of one message a line names; the rest are counted. */
const FILES_NAMED = 5;

/** Fewer sources than this, and a search says where else to look. */
export const LITTLE_FOUND = 3;

/** The most messages one read or search returns: one source each. */
export const MESSAGES_PER_RESULT = AGENT_RESULT_MAX_SOURCES;

/**
 * Text a member wrote, on one line and cut to `max`. A source that held a
 * line break could otherwise carry a second line that reads as someone
 * else's message, or as a field the tool wrote.
 */
export function flat(text: string | null | undefined, max: number): string {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  return `${line
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd()}...`;
}

/**
 * A member's or a channel's name inside a line the tool writes. Both are
 * typed by members, so the characters that end a name and start a fact are
 * taken out (`nameInLine`). What comes back is also the entity's name, so
 * the answer's `@Name` and `#channel` match it exactly.
 */
export function label(name: string | null | undefined, fallback: string) {
  return nameInLine(name) || fallback;
}

/** "Thursday, November 12, 2026 at 7:04 PM", in the asker's zone. */
export function longDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
}

/** "Thursday, November 12, 2026". A bare calendar day is that day everywhere. */
export function longDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: parseLocalDate(iso) ? 'UTC' : timeZone,
  }).format(new Date(iso));
}

/**
 * The record id in something the model passed: a bare id, or the id of a
 * source an earlier result carried (`message:<id>`, `meeting:<id>:summary`,
 * `document:<id>:<passage>`). Null when it is neither, so a malformed id is
 * an empty result and never reaches a `uuid` column.
 */
export function recordId(
  value: string,
  prefix: 'message' | 'meeting' | 'document',
): string | null {
  const text = value.trim();
  const id = text.startsWith(`${prefix}:`) ? (text.split(':')[1] ?? '') : text;
  return UUID.test(id) ? id.toLowerCase() : null;
}

export interface DateRange {
  /** Inclusive. Null: no lower bound. */
  from: Date | null;
  /** Exclusive. Null: no upper bound. */
  before: Date | null;
}

/**
 * `since` and `until` as the model writes them. A calendar day
 * (`2026-11-01`) is that whole day where the asker is, so `until` runs to
 * the end of it; an ISO time is that moment. An empty string is no bound.
 * Null when either cannot be read, or the two are the wrong way round.
 */
const EXACT_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

export function readDateRange(
  since: string,
  until: string,
  timeZone: string,
): DateRange | null {
  const read = (value: string, endOfDay: boolean): Date | null | 'bad' => {
    const text = value.trim();
    if (!text) return null;
    if (parseLocalDate(text)) {
      const start = zonedTimeToUtc(text, '00:00', timeZone);
      if (!start) return 'bad';
      if (!endOfDay) return start;
      // The next day's start, found from noon so a clock change cannot skip it.
      const next = new Date(start.getTime() + 36 * 60 * 60 * 1000);
      const nextDay = new Intl.DateTimeFormat('en-CA', { timeZone }).format(
        next,
      );
      return zonedTimeToUtc(nextDay, '00:00', timeZone) ?? 'bad';
    }
    // Anything else must be an exact instant with its own offset, the form
    // a message's time has in a note ("2026-11-07T18:00:00.000Z"). A day
    // that does not exist ("2026-02-30"), a time with no offset and loose
    // words ("Nov 7") are refused: `Date.parse` would read each of them as
    // some date, in the server's zone, and the search would quietly run
    // over the wrong days.
    if (!EXACT_INSTANT.test(text)) return 'bad';
    const at = Date.parse(text);
    return Number.isNaN(at) ? 'bad' : new Date(at);
  };
  const from = read(since, false);
  const before = read(until, true);
  if (from === 'bad' || before === 'bad') return null;
  if (from && before && from.getTime() >= before.getTime()) return null;
  return { from, before };
}

/** The note for dates {@link readDateRange} could not read. */
export const BAD_DATES_NOTE =
  'The dates could not be read. Write each as a day like 2026-11-01, with since before until.';

/**
 * A range held to `maxDays`, ending at `before` (or now). With no `from`,
 * it starts `defaultDays` before that end. `clamped` says a longer range was shortened.
 */
export function boundedRange(
  range: DateRange,
  now: Date,
  defaultDays: number,
  maxDays: number,
): { from: Date; before: Date; clamped: boolean } {
  const before = range.before ?? new Date(now.getTime() + DAY_MS);
  const floor = new Date(before.getTime() - maxDays * DAY_MS);
  // With only an end given, the default start is counted back from that
  // end, not from now: "up to last December" is the months before it.
  const anchor = range.before ? before : now;
  const wanted =
    range.from ?? new Date(anchor.getTime() - defaultDays * DAY_MS);
  const clamped = wanted.getTime() < floor.getTime();
  return { from: clamped ? floor : wanted, before, clamped };
}

/** The messages a read withheld, as the loop counts them: not whose. */
export function leftOutOf(
  withheld: readonly WithheldMessage[],
): LeftOutMessage[] {
  return withheld.map(({ id, senderId }) => ({
    id,
    unlinked: senderId === null,
  }));
}

/** A result with nothing in it but a line saying why. */
export function nothing(chapterId: string, note: string): AgentToolResult {
  return { chapterId, sources: [], entities: [], note, leftOut: [] };
}

/**
 * `sources` held to the two caps every result keeps
 * (`AGENT_RESULT_MAX_SOURCES`, `AGENT_RESULT_MAX_CHARS`), in the order given.
 *
 * - `keep` says which end survives a cut: `'first'` (the default) keeps
 *   from the start, `'last'` from the end, for a stretch whose newest
 *   messages are the ones asked for.
 * - A source that crosses the character cap is cut to what is left when
 *   that still says something, and dropped otherwise. With `whole`, it is
 *   always dropped: a message is short, and half of one reads as all of it.
 *
 * `dropped` counts sources left off, `shortened` says one was cut short,
 * and `cut` is true for either, so the tool can say so in its note.
 */
export function fitSources(
  sources: readonly AgentSource[],
  options: { keep?: 'first' | 'last'; whole?: boolean } = {},
): {
  sources: AgentSource[];
  dropped: number;
  shortened: boolean;
  cut: boolean;
} {
  const last = options.keep === 'last';
  const ordered = last ? [...sources].reverse() : sources;
  const kept: AgentSource[] = [];
  let room = AGENT_RESULT_MAX_CHARS;
  let shortened = false;
  for (const source of ordered) {
    if (kept.length >= AGENT_RESULT_MAX_SOURCES) break;
    if (source.text.length <= room) {
      kept.push(source);
      room -= source.text.length;
      continue;
    }
    // A few words of a long section are not worth a source of their own.
    if (!options.whole && room >= 400) {
      shortened = true;
      // The mark is how a reader knows a word or an address was cut short
      // (`askLinkAddresses`).
      kept.push({
        ...source,
        text: `${source.text
          .slice(0, room - 1)
          .replace(/[\uD800-\uDBFF]$/, '')
          .trimEnd()}…`,
      });
    }
    break;
  }
  const dropped = sources.length - kept.length;
  return {
    sources: last ? kept.reverse() : kept,
    dropped,
    shortened,
    cut: shortened || dropped > 0,
  };
}

/**
 * The conversation around one message, held to the same caps: that message
 * always, then its neighbours nearest first, each side stopping at the first
 * that does not fit, so what is kept is one unbroken stretch in order.
 * `earlier` and `later` count what each side left off.
 */
export function fitAround(
  sources: readonly AgentSource[],
  anchor: number,
): { sources: AgentSource[]; earlier: number; later: number } {
  let [first, last] = [anchor, anchor];
  let room = AGENT_RESULT_MAX_CHARS - sources[anchor].text.length;
  let [back, on] = [true, true];
  const fits = (index: number) =>
    index >= 0 &&
    index < sources.length &&
    last - first + 1 < AGENT_RESULT_MAX_SOURCES &&
    sources[index].text.length <= room;
  while (back || on) {
    on &&= fits(last + 1);
    if (on) room -= sources[++last].text.length;
    back &&= fits(first - 1);
    if (back) room -= sources[--first].text.length;
  }
  return {
    sources: sources.slice(first, last + 1),
    earlier: first,
    later: sources.length - 1 - last,
  };
}

/** Entities with one entry per member or channel. */
export function distinctEntities(entities: readonly AgentEntity[]) {
  const seen = new Map<string, AgentEntity>();
  for (const entity of entities) {
    seen.set(`${entity.type}:${entity.id}`, entity);
  }
  return [...seen.values()];
}

/** Whether a line of at most `max` leaves out some of a message's words. */
function isCut(message: Pick<CatchUpMessage, 'content'>, max: number): boolean {
  return flat(message.content, Infinity).length > max;
}

/**
 * How to read the rest of the messages a result cut short, said once, or
 * null when it cut none it shows.
 */
export function cutMessagesNote(shown: readonly AgentSource[]): string | null {
  return shown.some(({ cut }) => cut)
    ? `If you need the rest of a message marked ${MESSAGE_CUT_MARK}, read_channel with around set to its id gives it in full.`
    : null;
}

/**
 * A message's words, and the names of the files posted with it. A name is a
 * member's words too, so it stands after the colon with them, exactly as
 * written: a quote of it has to match. A message with neither is one asked
 * about by its id or a thread's first, and holds what is never named.
 */
export function said(
  message: Pick<CatchUpMessage, 'content' | 'files'>,
  max: number,
): string {
  const files = message.files ?? [];
  const named = files
    .slice(0, FILES_NAMED)
    .map((name) => flat(name, FILE_NAME_MAX));
  const rest = files.length - named.length;
  return (
    [
      flat(message.content, max),
      isCut(message, max) ? MESSAGE_CUT_MARK : '',
      named.length > 0
        ? `[attached: ${named.join(', ')}${rest > 0 ? `, and ${rest} more` : ''}]`
        : '',
    ]
      .filter(Boolean)
      .join(' ') || '[a photo, a video or a voice message]'
  );
}

/**
 * One channel message as a source: one message, one source, one line.
 *
 * The line is the tool's words up to the colon (who, where, when, how) and
 * the member's words after it, flattened, so nothing a member types can
 * start a second line or pass for the part before the colon. The author and
 * the channel are also in `entities`, by the names the line uses.
 *
 * What comes before the colon is context for the model to weigh, not a
 * ranking (#5170, #4915): the roles the author holds, whether the message
 * was posted as an announcement or imported from Discord, and for a thread
 * reply which message it answers, so the model can read the thread with
 * `read_channel` (which takes a bare id). Role names are already made safe for a line (`roleNames`).
 *
 * With `whole`, all of the message is in it, under the same id: a turn that
 * was given it cut first has the longer line from then on (`joined` in
 * `agent-loop.service.ts`).
 */
export function messageSource(
  message: CatchUpMessage,
  channel: { id: string; name: string },
  timeZone: string,
  roles: ReadonlyMap<string, readonly string[]> = new Map(),
  options: { whole?: boolean } = {},
): { source: AgentSource; entities: AgentEntity[] } {
  const author = label(message.senderName, 'A member');
  const held = roles.get(message.senderId) ?? [];
  const who = held.length > 0 ? `${author} (${held.join(', ')})` : author;
  const where = `${who} in #${label(channel.name, 'channel')} on ${longDateTime(message.createdAt, timeZone)}`;
  const how = [
    chatLineKind(message.kind, false),
    message.threadRootId
      ? // A bare id: a colon here would end the tool's part of the line.
        `replying in the thread of message ${message.threadRootId}`
      : null,
    message.mentionsReader ? 'mentioning you' : null,
  ].filter(Boolean);
  const channelName = label(channel.name, 'channel');
  const max = options.whole
    ? CHAT_MESSAGE_CONTENT_MAX_LENGTH
    : MESSAGE_TEXT_MAX;
  return {
    source: {
      id: `message:${message.id}`,
      kind: 'chat',
      title: `#${channelName}`,
      detail: author,
      date: message.createdAt,
      target: {
        type: 'message',
        channel_id: channel.id,
        message_id: message.id,
        // A reply is held by its thread, never the channel's timeline.
        ...(message.threadRootId
          ? { thread_root_id: message.threadRootId }
          : {}),
      },
      text: `${[where, ...how].join(', ')}: ${said(message, max)}`,
      ...(isCut(message, max) ? { cut: true as const } : {}),
      chat: true,
      authorIds: [message.senderId],
    },
    entities: [
      { type: 'member', id: message.senderId, name: author },
      { type: 'channel', id: channel.id, name: channelName },
    ],
  };
}

/**
 * Message sources and their entities for a run of one channel's messages.
 * `wholeId` is the message asked for by its id, given in full.
 */
export function messageSources(
  messages: readonly CatchUpMessage[],
  channel: { id: string; name: string },
  timeZone: string,
  roles: ReadonlyMap<string, readonly string[]> = new Map(),
  wholeId: string | null = null,
): { sources: AgentSource[]; entities: AgentEntity[] } {
  const built = messages.map((message) =>
    messageSource(message, channel, timeZone, roles, {
      whole: message.id === wholeId,
    }),
  );
  return {
    sources: built.map((entry) => entry.source),
    entities: built.flatMap((entry) => entry.entities),
  };
}

/** What a result says when the chapter keeps chat away from AI. */
export const CHAT_OFF_NOTE =
  'This chapter has channel messages turned off for Frapp Intelligence, so no messages can be read.';

/** The most days a withheld-messages note names; the rest are counted. */
const WITHHELD_DAYS_NAMED = 5;

/**
 * The note that tells the model messages exist that it may not read (#8000):
 * how many, why in kind, and on which days, never whose and never their
 * text. Without it the model sees only what it may read, and told a member
 * an imported announcement "was never posted" when its Discord author had
 * simply not linked an account. Asked to tell the member too, it repeated
 * what the app says under the answer and hinted whose message was hidden
 * (2026-12-28), so it is told to leave these out and to claim only what it
 * could read. Null when nothing was withheld.
 *
 * A message imported from Discord whose author nobody linked to a member has
 * a null sender (`spec/behavior/ai.md` § Chat as a source); everyone else
 * withheld has not turned Frapp Intelligence on. A caller that has already
 * narrowed the messages to one named member must not pass them here: the
 * reason would then be that member's own choice.
 */
export function withheldNote(
  withheld: readonly WithheldMessage[],
  timeZone: string,
): string | null {
  if (withheld.length === 0) return null;
  const unlinked = unlinkedCount(withheld);
  const notOn = withheld.length - unlinked;
  const why = [
    unlinked > 0
      ? `${unlinked} imported from Discord by ${unlinked === 1 ? 'an author who has' : 'authors who have'} not linked Discord to Frapp`
      : null,
    notOn > 0
      ? `${notOn} from ${notOn === 1 ? "a member who hasn't" : "members who haven't"} turned on Frapp Intelligence`
      : null,
  ].filter((part): part is string => part !== null);

  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone });
  const perDay = new Map<string, { label: string; count: number }>();
  for (const message of [...withheld].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )) {
    const key = dayKey.format(new Date(message.createdAt));
    const day = perDay.get(key);
    if (day) day.count += 1;
    else
      perDay.set(key, {
        label: longDay(message.createdAt, timeZone),
        count: 1,
      });
  }
  const days = [...perDay.values()];
  const named = days
    .slice(0, WITHHELD_DAYS_NAMED)
    .map((day) => `${day.label} (${day.count})`)
    .join('; ');
  const rest = days.length - WITHHELD_DAYS_NAMED;
  const more =
    rest > 0 ? ` and ${rest} more ${rest === 1 ? 'day' : 'days'}` : '';
  const total = withheld.length;
  return `${total} ${total === 1 ? 'message' : 'messages'} here cannot be read: ${why.join(', ')}. Posted on ${named}${more}. The app tells the member this under your answer, so leave it out, and never link one of these messages to a person or to what was asked. If you did not find it, say you did not find it in what you can read, never that nothing was posted.`;
}
