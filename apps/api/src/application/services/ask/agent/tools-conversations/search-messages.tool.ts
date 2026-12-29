import { Injectable } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { CatchUpMessageRow } from '#domain/repositories/chat-catch-up.repository.interface';
import {
  WRITTEN_MESSAGE_KINDS,
  type CatchUpMessage,
  type WithheldMessage,
} from '#domain/utils/chat-catch-up';
import { ChatCatchUpService } from '../../../chat-catch-up/chat-catch-up.service';
import { CHAT_SOURCE_TYPE } from '../../../corpus/chat-message-corpus-source';
import { CorpusRetrievalService } from '../../../corpus/corpus-retrieval.service';
import { SearchService } from '../../../search.service';
import {
  AGENT_RESULT_MAX_CHARS,
  AGENT_RESULT_MAX_SOURCES,
  type AgentEntity,
  type AgentReadTool,
  type AgentSource,
  type AgentToolContext,
  type AgentToolResult,
} from '../agent-tool';
import {
  ConversationScope,
  NO_SUCH_CHANNEL_NOTE,
  memberNote,
  takenForNote,
  type OpenChannel,
} from './conversation-scope';
import {
  BAD_DATES_NOTE,
  CHAT_OFF_NOTE,
  LITTLE_FOUND,
  MESSAGES_PER_RESULT,
  cutMessagesNote,
  distinctEntities,
  fitSources,
  leftOutOf,
  messageSource,
  nothing,
  readDateRange,
  withheldNote,
} from './conversation-lines';

/**
 * Hits asked of the search by words: more than a result holds, because
 * cards among them are dropped after.
 */
const WORD_HITS = 40;
/** Conversations the search by meaning opens, best first. */
const MEANING_PASSAGES = 4;
/** Messages kept from each conversation, counted after consent and blocks. */
const MESSAGES_PER_PASSAGE = MESSAGES_PER_RESULT / MEANING_PASSAGES;
const WRITTEN_KINDS: readonly string[] = WRITTEN_MESSAGE_KINDS;
/**
 * The half that finds a message worded another way did not run. Never read
 * as "nothing matched".
 */
const WORDS_ONLY_NOTE =
  'Searching by meaning could not run, so only exact words were searched: a message that puts it another way may still be there.';

/** What a search of messages does not cover, said when it found little. */
const IN_RECORDS_NOTE =
  'This searched channel messages only. What a meeting decided or a document says is in search_records.';

/** Whether the chapter keeps documents or minutes for that note to name. */
function recordsOn(context: AgentToolContext): boolean {
  return ['documents', 'meetings'].some((module) =>
    isModuleEnabled(context.enabledModules, module),
  );
}

/** `SearchService` answers nothing for less (`spec/behavior/search.md`). */
const MIN_QUERY = 3;

const input = z.object({
  query: z
    .string()
    .max(200)
    .default('')
    .describe(
      'What to look for: a few words on the topic ("formal venue deposit"). May be empty when `from`, `since` or `until` narrows the search, for everything one member said or everything in a stretch of days.',
    ),
  channel: z
    .string()
    .max(120)
    .default('')
    .describe(
      'Only this channel, by name ("general"). Empty for every channel the member can open.',
    ),
  from: z
    .string()
    .max(120)
    .default('')
    .describe(
      'Only messages this member wrote, by their name as the roster writes it or the nickname the chapter shows, or "me" for the member who is asking.',
    ),
  since: z
    .string()
    .max(40)
    .default('')
    .describe('Only messages from this day on, as 2026-11-01.'),
  until: z
    .string()
    .max(40)
    .default('')
    .describe('Only messages up to the end of this day, as 2026-11-07.'),
});
type Args = z.infer<typeof input>;

/**
 * Finds channel messages: by their words, and by what they are about.
 *
 * Two searches, because each misses what the other finds. Members ask in
 * their own words ("did anyone sort out the bus for formal"), and the
 * message that answers may share none of them ("coach is booked, deposit
 * went Tuesday").
 *
 * - **By words** is the message half of the app's own search (`GET
 *   /v1/search`, `SearchService.searchMessagesIn`): exact, newest first, narrowed by channel, sender and
 *   dates in the query. It also answers a search with no words at all,
 *   "everything Jordan posted this week".
 * - **By meaning** is the chapter's index (`CorpusRetrievalService`),
 *   narrowed in the database to chat, to the channels the asker can open,
 *   and to the member and dates asked for. A hit there is a stretch of
 *   conversation, so it is used only to find where to read: the messages
 *   themselves are read from the channel through `ChatCatchUpService`, and
 *   each becomes its own source like any other message.
 *
 * Every message that comes back passed the same checks, whichever search
 * found it: its channel is one the asker can open and is never a direct
 * message, its author said yes, the asker has not blocked them, and it is
 * not under a recruitment candidate's card. What consent left out is
 * counted.
 *
 * `from` is a name, matched against the roster (`ConversationScope` says
 * why names). A name that fits more than one member reads nothing and says
 * so, without saying who.
 */
@Injectable()
export class SearchMessagesTool implements AgentReadTool<Args> {
  readonly name = 'search_messages';
  readonly description =
    'Searches messages in the chapter channels the member can open, by words and by meaning. Can be narrowed to one channel, to what one member wrote ("me" for the asker), and to a stretch of days. Returns single messages: words are matched on the channels\' timelines, and the search by meaning also finds thread replies, each naming the message whose thread it is in. read_channel shows one in full with the conversation or the thread around it.';
  readonly reading = 'Searching messages';
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = null;
  readonly effect = 'read' as const;
  readonly input = input;

  constructor(
    private readonly scope: ConversationScope,
    private readonly search: SearchService,
    private readonly retrieval: CorpusRetrievalService,
    private readonly catchUp: ChatCatchUpService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, timeZone } = context;
    const reader = { chapterId, userId };
    const query = args.query.trim();

    const range = readDateRange(args.since, args.until, timeZone);
    if (!range) return nothing(chapterId, BAD_DATES_NOTE);
    const narrowed = Boolean(args.from.trim() || range.from || range.before);
    if (query.length < MIN_QUERY && !narrowed) {
      return nothing(
        chapterId,
        'Give at least three characters to search for, or narrow by from, since or until. To read a channel in order, use read_channel.',
      );
    }

    const open = await this.scope.openChannels(context);
    if (open.length === 0) {
      return nothing(chapterId, 'There are no channels to search.');
    }
    let channels = open;
    if (args.channel.trim()) {
      const channel = this.scope.findChannel(open, args.channel);
      if (!channel) return nothing(chapterId, NO_SUCH_CHANNEL_NOTE);
      channels = [channel];
    }
    let fromUserId: string | undefined;
    let takenFor: string | null = null;
    if (args.from.trim()) {
      const member = await this.scope.findMember(context, args.from);
      if (member.status !== 'found') {
        return nothing(chapterId, memberNote(member));
      }
      fromUserId = member.userId;
      takenFor = takenForNote(member);
    }
    const since = range.from?.toISOString();
    const until = range.before?.toISOString();
    const channelOf = new Map(channels.map((channel) => [channel.id, channel]));

    const [byWords, byMeaning] = await Promise.all([
      this.byWords(reader, query, channelOf, {
        fromUserId,
        since,
        until,
      }),
      query.length >= MIN_QUERY
        ? this.byMeaning(context, query, channelOf, {
            fromUserId,
            since,
            until,
          })
        : Promise.resolve<MeaningFound>({
            passages: [],
            withheld: [],
            chatOff: false,
            ran: true,
          }),
    ]);
    if (byWords.chatOff || byMeaning.chatOff) {
      return nothing(chapterId, CHAT_OFF_NOTE);
    }

    // Exact matches first, newest first; then the conversations the meaning
    // search opened, sharing the room left after word hits so every passage
    // appears, with each passage's kept messages in conversation order.
    const allFound = [...byWords.found, ...byMeaning.passages.flat()].map(
      ({ message }) => message,
    );
    const [roles, withFiles] = await Promise.all([
      this.scope.authorRoles(
        context,
        allFound.map((message) => message.senderId),
      ),
      this.catchUp.withFiles(reader, allFound),
    ]);
    const filed = new Map(withFiles.map((message) => [message.id, message]));
    const sourceOf = ({ message, channel }: FoundEntry) =>
      messageSource(filed.get(message.id) ?? message, channel, timeZone, roles);
    const seen = new Set<string>();
    const wordSources: AgentSource[] = [];
    const entities: AgentEntity[] = [];
    for (const entry of byWords.found) {
      if (seen.has(entry.message.id)) continue;
      seen.add(entry.message.id);
      const built = sourceOf(entry);
      wordSources.push(built.source);
      entities.push(...built.entities);
    }
    const passageSources: AgentSource[][] = [];
    for (const passage of byMeaning.passages) {
      const builtPassage: AgentSource[] = [];
      for (const entry of passage) {
        if (seen.has(entry.message.id)) continue;
        seen.add(entry.message.id);
        const built = sourceOf(entry);
        builtPassage.push(built.source);
        entities.push(...built.entities);
      }
      if (builtPassage.length > 0) {
        passageSources.push(builtPassage);
      }
    }
    const sources = orderMeaningSources(wordSources, passageSources);
    const fitted = fitSources(sources, { whole: true });
    const authors = new Set(
      fitted.sources.flatMap((source) => source.authorIds),
    );
    const shownChannels = new Set(
      fitted.sources.flatMap((source) =>
        source.target?.type === 'message' ? [source.target.channel_id] : [],
      ),
    );
    // Each message once, however many of the two searches and their
    // stretches met it; and under `from`, only that member's, since no one
    // else's message would have been shown.
    const withheld = [
      ...new Map(
        [...byWords.withheld, ...byMeaning.withheld]
          .filter((message) => !fromUserId || message.senderId === fromUserId)
          .map((message) => [message.id, message] as const),
      ).values(),
    ];
    const wordsOnly = !byMeaning.ran;
    const notes = [
      takenFor,
      fitted.sources.length === 0
        ? wordsOnly
          ? 'No message you can read has those exact words.'
          : 'No message you can read matched.'
        : fitted.cut
          ? `${fitted.dropped} more matching messages are not shown. Narrow the search to see them.`
          : null,
      wordsOnly ? WORDS_ONLY_NOTE : null,
      cutMessagesNote(fitted.sources),
      query.length >= MIN_QUERY &&
      fitted.sources.length < LITTLE_FOUND &&
      recordsOn(context)
        ? IN_RECORDS_NOTE
        : null,
      // Under `from` every withheld message is that one member's, so a
      // reason or a day would tell the model their own consent choice: the
      // count reaches the member's note as before, and the model is told
      // nothing (#8000).
      fromUserId ? null : withheldNote(withheld, timeZone),
    ].filter((line): line is string => line !== null);
    return {
      chapterId,
      sources: fitted.sources,
      entities: distinctEntities(
        entities.filter((entity) =>
          entity.type === 'member'
            ? authors.has(entity.id)
            : shownChannels.has(entity.id),
        ),
      ),
      note: notes.length > 0 ? notes.join(' ') : null,
      leftOut: leftOutOf(withheld),
    };
  }

  /** The app's message search, held to chapter channels and to consent. */
  private async byWords(
    reader: { chapterId: string; userId: string },
    query: string,
    channelOf: ReadonlyMap<string, OpenChannel>,
    filters: { fromUserId?: string; since?: string; until?: string },
  ): Promise<Found> {
    const messages = await this.search.searchMessagesIn(
      reader.chapterId,
      reader.userId,
      query.length >= MIN_QUERY ? query : '',
      [...channelOf.keys()],
      {
        ...(filters.fromUserId ? { fromUserId: filters.fromUserId } : {}),
        ...(filters.since ? { after: filters.since } : {}),
        ...(filters.until ? { before: filters.until } : {}),
      },
      WORD_HITS,
    );
    // The search was held to the chapter channels this member can open, but
    // returns every kind of row. Only a member's words go further, and never
    // a row the search masked as blocked. The app's word search reads channel
    // timelines only for now (thread results are #6108, part of #3785), so no
    // reply arrives here yet; the search by meaning below finds them. A reply
    // keeps its thread when one does arrive, and `readableAmong` then drops
    // one under a recruitment candidate's card, as every chat read does
    // (#5180).
    const rows: (CatchUpMessageRow & { channel_id: string })[] = messages
      .filter(
        (message) =>
          !message.sender_blocked &&
          channelOf.has(message.channel_id) &&
          // A row from before kinds existed is plain text.
          WRITTEN_KINDS.includes(message.kind ?? 'text') &&
          message.content.trim() !== '',
      )
      .map((message) => ({
        id: message.id,
        channel_id: message.channel_id,
        sender_id: message.sender_id,
        content: message.content,
        created_at: message.created_at,
        thread_root_id: message.thread_root_id ?? null,
        mentions: message.mentions ?? null,
        kind: message.kind ?? 'text',
      }));
    const readable = await this.catchUp.readableAmong(reader, rows);
    const channelIdOf = new Map(rows.map((row) => [row.id, row.channel_id]));
    return {
      found: readable.messages.flatMap((message) => {
        const channel = channelOf.get(channelIdOf.get(message.id) ?? '');
        return channel ? [{ message, channel }] : [];
      }),
      withheld: readable.withheld,
      chatOff: readable.chatOff,
    };
  }

  /**
   * The index, used as a pointer: where the conversations about this are.
   * The messages are then read from the channel, so what reaches the model
   * is checked now, not as it stood when the passage was indexed.
   */
  private async byMeaning(
    context: AgentToolContext,
    query: string,
    channelOf: ReadonlyMap<string, OpenChannel>,
    filters: { fromUserId?: string; since?: string; until?: string },
  ): Promise<MeaningFound> {
    const reader = { chapterId: context.chapterId, userId: context.userId };
    const retrieved = await this.retrieval.retrieve(
      {
        chapterId: context.chapterId,
        actingUserId: context.userId,
        query,
        limit: MEANING_PASSAGES,
        filter: {
          sourceTypes: [CHAT_SOURCE_TYPE],
          channelIds: [...channelOf.keys()],
          ...(filters.fromUserId ? { authorId: filters.fromUserId } : {}),
          ...(filters.since ? { since: filters.since } : {}),
          ...(filters.until ? { until: filters.until } : {}),
        },
        ...(context.signal === undefined ? {} : { signal: context.signal }),
      },
      context.now,
    );
    // The index being unavailable (a switch, the member's answer, a cap)
    // costs this half only: the search by words still answers. So does a
    // provider failure, when the index could only match words: this tool's
    // other half already searched by words, in the channels themselves.
    if (retrieved.status !== 'ok' || retrieved.wordsOnly) {
      return { passages: [], withheld: [], chatOff: false, ran: false };
    }

    const stretches = await Promise.all(
      retrieved.passages.map(async (passage) => {
        const channel = channelOf.get(passage.channelId ?? '');
        if (!channel || (!passage.messageId && !passage.sourceAt)) return null;
        const stretch = await this.catchUp.readConversation(reader, {
          channelId: channel.id,
          anchorId: passage.messageId,
          anchorAt: passage.sourceAt,
          ...(filters.until ? { before: filters.until } : {}),
          // One member's words can sit anywhere in the conversation, so
          // all of it is read and theirs are picked out below.
          keep: filters.fromUserId
            ? MESSAGES_PER_RESULT
            : Math.min(
                Math.max(passage.messageCount ?? 1, 1),
                MESSAGES_PER_PASSAGE,
              ),
          readLimit: MESSAGES_PER_RESULT,
        });
        return stretch ? { stretch, channel } : null;
      }),
    );
    const passages: FoundEntry[][] = [];
    const withheld: WithheldMessage[] = [];
    let chatOff = false;
    for (const entry of stretches) {
      if (!entry) continue;
      chatOff ||= entry.stretch.chatOff;
      withheld.push(...entry.stretch.withheld);
      const theirs = entry.stretch.messages.filter(
        (message) =>
          !filters.fromUserId || message.senderId === filters.fromUserId,
      );
      const entries = theirs
        .slice(0, MESSAGES_PER_PASSAGE)
        .map((message) => ({ message, channel: entry.channel }));
      if (entries.length > 0) {
        passages.push(entries);
      }
    }
    return { passages, withheld, chatOff, ran: true };
  }
}

interface FoundEntry {
  message: CatchUpMessage;
  channel: OpenChannel;
}

interface Found {
  found: FoundEntry[];
  /** Left out for consent. Counted once each, never shown. */
  withheld: WithheldMessage[];
  /** The chapter has channel messages switched off for AI. */
  chatOff: boolean;
}

interface MeaningFound {
  /** False when the search by meaning was wanted and could not run. */
  ran: boolean;
  passages: FoundEntry[][];
  /** Left out for consent. Counted once each, never shown. */
  withheld: WithheldMessage[];
  /** The chapter has channel messages switched off for AI. */
  chatOff: boolean;
}

/**
 * Allocates the source and character room left after word hits round-robin
 * across meaning passages so every matched conversation gets its first
 * messages before any passage takes its later ones, while keeping each
 * passage's chosen messages contiguous in conversation order.
 */
function orderMeaningSources(
  wordSources: readonly AgentSource[],
  passageSources: readonly (readonly AgentSource[])[],
): AgentSource[] {
  const wordChars = wordSources.reduce(
    (sum, source) => sum + source.text.length,
    0,
  );
  let roomSources = AGENT_RESULT_MAX_SOURCES - wordSources.length;
  let roomChars = AGENT_RESULT_MAX_CHARS - wordChars;
  const taken = passageSources.map(() => 0);

  while (roomSources > 0 && roomChars > 0) {
    let progressed = false;
    for (let i = 0; i < passageSources.length; i += 1) {
      if (roomSources <= 0) break;
      const passage = passageSources[i];
      if (taken[i] >= passage.length) continue;
      const next = passage[taken[i]];
      if (next.text.length <= roomChars) {
        taken[i] += 1;
        roomSources -= 1;
        roomChars -= next.text.length;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  const chosen: AgentSource[] = [];
  const unchosen: AgentSource[] = [];
  for (let i = 0; i < passageSources.length; i += 1) {
    const passage = passageSources[i];
    chosen.push(...passage.slice(0, taken[i]));
    unchosen.push(...passage.slice(taken[i]));
  }
  return [...wordSources, ...chosen, ...unchosen];
}
