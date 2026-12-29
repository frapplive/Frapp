import { Injectable } from '@nestjs/common';
import { documentFileKind, isModuleEnabled } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import {
  unlinkedCount,
  type WithheldMessage,
} from '#domain/utils/chat-catch-up';
import { wordStems } from '#domain/utils/word-stems';
import { ChapterDocumentService } from '../../../chapter-document.service';
import { ChatCatchUpService } from '../../../chat-catch-up/chat-catch-up.service';
import { CorpusRetrievalService } from '../../../corpus/corpus-retrieval.service';
import type {
  AgentEntity,
  AgentReadTool,
  AgentSource,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import {
  CHAT_OFF_NOTE,
  FILE_NAME_MAX,
  distinctEntities,
  fitSources,
  flat,
  longDay,
  messageSource,
  nothing,
  withheldNote,
} from './conversation-lines';
import { ConversationScope } from './conversation-scope';
import { DOCUMENT_SOURCE_TYPE } from './search-records.tool';

/** Files one result lists. */
const LISTED = 15;
/**
 * Files posted in channels one lookup reads, newest first: this many with
 * every word of the name, and this many with any of them.
 */
const CHAT_FILES_READ = 60;

const KINDS = ['any', 'pdf', 'word', 'spreadsheet', 'slides', 'image'] as const;
type Kind = (typeof KINDS)[number];

const input = z.object({
  name: z
    .string()
    .max(160)
    .default('')
    .describe(
      'What the member called the file, every word that says which one it is ("housing tasks"). Empty lists the newest files, for "the file I just uploaded".',
    ),
  kind: z
    .enum(KINDS)
    .default('any')
    .describe(
      'Only files of one format: a spreadsheet (Excel or Google Sheet), slides (PowerPoint or Google Slides), a pdf, a word document (Word or Google Doc) or an image.',
    ),
});
type Args = z.infer<typeof input>;

/**
 * Whether a file is in the format group asked for, by Documents' own
 * classifier. A Google Doc or Slides deck copied from Drive is stored as a
 * PDF (only Sheets come over as a spreadsheet), so a Drive PDF also counts
 * as a word document or a slide deck: the name still has to match.
 */
export function isOfKind(
  document: Pick<
    ChapterDocument,
    'content_type' | 'storage_path' | 'drive_file_id'
  >,
  kind: Kind,
): boolean {
  if (kind === 'any') return true;
  const found = documentFileKind(document);
  return (
    found === kind ||
    (found === 'pdf' &&
      document.drive_file_id !== null &&
      (kind === 'word' || kind === 'slides'))
  );
}

const KIND_WORDS: Record<Exclude<Kind, 'any'> | 'other', string> = {
  pdf: 'a PDF',
  word: 'a Word document',
  spreadsheet: 'a spreadsheet',
  slides: 'a slide deck',
  image: 'an image',
  other: 'a file',
};

/** The words of a name (`wordStems`); one with none ("W-9", "5") is looked up whole. */
export function nameWords(text: string): string[] {
  const words = wordStems(text);
  const whole = text.trim().toLowerCase();
  return words.length > 0 ? words : whole ? [whole] : [];
}

/**
 * How well a title matches the words: ten for each word inside it, as
 * Documents' search matches ("laws" in "Bylaws", "schedule" in
 * "RushSchedule"), and one more for each that starts one of its words, so
 * "Housing Tasks" ranks above "Warehousing tasks".
 */
export function titleScore(title: string, words: readonly string[]): number {
  const lower = title.toLowerCase();
  const starts: string[] = lower.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.reduce(
    (score, word) =>
      lower.includes(word)
        ? score + 10 + (starts.some((t) => t.startsWith(word)) ? 1 : 0)
        : score,
    0,
  );
}

/**
 * The words neither a file's title nor what it is filed under holds: its
 * type and its folder say what a file is as often as its title does ("Fall
 * 2026", filed as "Room roster").
 */
export function wordsMissing(
  document: Pick<ChapterDocument, 'title' | 'document_type' | 'folder'>,
  words: readonly string[],
): string[] {
  return notIn(
    [document.title, document.document_type, document.folder],
    words,
  );
}

function notIn(
  parts: readonly (string | null)[],
  words: readonly string[],
): string[] {
  const held = parts.join(' ').toLowerCase();
  return words.filter((word) => !held.includes(word));
}

/** A file the lookup found, wherever it is, and how close its name is. */
interface FoundFile {
  score: number;
  /** The words asked for that nothing about it holds. */
  missing: string[];
  /** When it was uploaded or posted, ISO. */
  at: string;
  /** Its id in Documents. Null for one posted in a channel. */
  documentId: string | null;
  /** `readable`: the documents Frapp holds the text of. */
  source: (readable: ReadonlySet<string>) => {
    source: AgentSource;
    entities: AgentEntity[];
  };
}

interface ChatFiles {
  files: FoundFile[];
  /** Messages whose file has the whole name, left out for consent. */
  withheld: WithheldMessage[];
  /** Why a file posted in a channel can be missing here. Null when none can. */
  unread: keyof typeof UNREAD | null;
}

/**
 * What a lookup did not read of the files posted in channels. Said whenever
 * the file asked for wasn't found, so "it isn't there" is never said of a
 * place nobody looked.
 */
const UNREAD = {
  off: `${CHAT_OFF_NOTE} Files posted in channels were not looked for either.`,
  pictures:
    'Pictures posted in channels have no names to look up, so one may be there: look for it in the messages.',
  older:
    'Only the newest files posted in channels were looked through, so an older one may be there: try the one word of its name that the fewest files would have.',
} as const;

/**
 * Said when no file holds every word of the name. Handed the one file whose
 * name held "roster", Ask gave it to a member who had asked for a different
 * roster. It is said here, when it is true of what was just found, and not in
 * the prompt, where every question would be answered under it.
 */
function partOfTheName(where: string, chatOff: boolean): string {
  const none = where
    ? `No file you can open, ${where}, has every word of that name.`
    : 'No file listed here has every word of that name.';
  const then = chatOff
    ? "say first that you couldn't find the one asked for, and never give one of these as it."
    : "look for the one asked for in the messages too, and if it isn't there, say first that you couldn't find it, and never give one of these as it.";
  return `${none} When a word one lacks is what tells the one asked for from another, it is a different file: ${then}`;
}

/** Said when no file matches at all. */
function noFile(
  kind: Kind,
  named: boolean,
  where: string,
  chatOff: boolean,
): string {
  const file = kind === 'any' ? 'file' : `file that is ${KIND_WORDS[kind]}`;
  if (!named) {
    return where
      ? `There is no ${file} you can open ${where}.`
      : `No ${file} was found.`;
  }
  const none = where
    ? `No ${file} you can open, ${where}, has a name with those words.`
    : `No ${file} was found with those words in its name.`;
  return `${none} Try fewer or other words from its name${chatOff ? '.' : ', and look for it in the messages.'}`;
}

/**
 * Which words of the name each file listed lacks, by its id. In the note and
 * not beside the file, because a source keeps its first text for the whole
 * turn and the next lookup asks for another name.
 */
function lackNote(
  files: readonly { id: string; missing: readonly string[] }[],
): string | null {
  const lacking = files.filter(({ missing }) => missing.length > 0);
  if (lacking.length === 0) return null;
  const each = lacking.map(
    ({ id, missing }) => `${id} lacks ${missing.join(', ')}`,
  );
  return `Words of that name each file lacks: ${each.join('; ')}.`;
}

/**
 * The chapter's library looked up by the words of a file's title, type and
 * folder, in the list Documents itself shows
 * (`ChapterDocumentService.findByChapter`), which holds only the files this
 * member may see. It lists every file, read or not, and says for each
 * whether Frapp holds its text: a file the index could not read (a format it
 * doesn't read, or a scan; `spec/architecture/README.md` § 13 lists what it
 * reads) has no passages, so `search_records` can never find it, and Ask
 * would otherwise say a file the member is looking at does not exist (#6666).
 *
 * A file posted in a channel and never saved to Documents is looked up beside
 * them by its name (Paul, 2026-12-28, #9330). It is the message it was posted
 * in: the source opens there, and every rule of a message a model reads holds
 * (`ChatCatchUpService.readableAmong`). What is in it is never read.
 *
 * No module turns the tool off: a chapter without Documents still posts files
 * in its channels. The library is read only while Documents is on.
 */
@Injectable()
export class FindDocumentsTool implements AgentReadTool<Args> {
  readonly name = 'find_documents';
  readonly description =
    "Finds files by their name, or lists the newest ones: those in the chapter's Documents, with each file's format, folder and upload date and whether Frapp can read what is in it, and those posted in the channels the member can open, with the message each was posted in (never a photo, a video or a voice message). Use it whenever the member names a file or says they just uploaded one; read_document then reads one in Documents that Frapp can read.";
  readonly reading = 'Looking through files';
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = null;
  readonly effect = 'read' as const;
  readonly input = input;

  constructor(
    private readonly documents: ChapterDocumentService,
    private readonly retrieval: CorpusRetrievalService,
    private readonly scope: ConversationScope,
    private readonly catchUp: ChatCatchUpService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, timeZone } = context;
    const words = nameWords(args.name);
    const [library, chat] = await Promise.all([
      this.inDocuments(args.kind, words, context),
      this.inChannels(args.kind, words, context),
    ]);
    const matching = [...library, ...chat.files]
      .filter(({ missing }) => !words.length || missing.length < words.length)
      .sort(
        (a, b) =>
          a.missing.length - b.missing.length ||
          b.score - a.score ||
          b.at.localeCompare(a.at),
      );
    const where = [
      this.documentsOn(context) ? 'in Documents' : null,
      chat.unread === null ? 'posted in a channel' : null,
    ]
      .filter(Boolean)
      .join(' or ');
    const chatOff = chat.unread === 'off';
    // Nothing is missing from a full list of the newest files, or once a file
    // has every word of the name.
    const answered = words.length
      ? matching[0]?.missing.length === 0
      : chat.unread === 'older' && matching.length > LISTED;
    const unread =
      chat.unread === null || answered ? null : UNREAD[chat.unread];
    const hidden = withheldNote(chat.withheld, timeZone);
    const leftOut = {
      leftOutMessages: chat.withheld.length,
      unlinkedMessages: unlinkedCount(chat.withheld),
    };
    const ranked = matching.slice(0, LISTED);
    if (ranked.length === 0) {
      const none = noFile(args.kind, words.length > 0, where, chatOff);
      return {
        ...nothing(chapterId, [none, unread, hidden].filter(Boolean).join(' ')),
        ...leftOut,
      };
    }

    const inDocuments = ranked.flatMap(({ documentId }) => documentId ?? []);
    const readable =
      inDocuments.length > 0
        ? await this.retrieval.indexedAmong(
            chapterId,
            DOCUMENT_SOURCE_TYPE,
            inDocuments,
          )
        : new Set<string>();
    const built = ranked.map(({ source, missing }) => ({
      ...source(readable),
      missing,
    }));
    const fitted = fitSources(built.map(({ source }) => source));
    const shown = new Set(fitted.sources.map(({ id }) => id));
    const notes = [
      matching[0].missing.length > 0 ? partOfTheName(where, chatOff) : null,
      lackNote(
        built
          .filter(({ source }) => shown.has(source.id))
          .map(({ source, missing }) => ({ id: source.id, missing })),
      ),
      matching.length > ranked.length || fitted.dropped > 0
        ? 'More files matched than are listed here: the closest names first, then the newest. Add words from the name to narrow it.'
        : null,
      unread,
      hidden,
    ].filter((line) => line !== null);
    return {
      chapterId,
      sources: fitted.sources,
      entities: distinctEntities(
        built.flatMap(({ source, entities }) =>
          shown.has(source.id) ? entities : [],
        ),
      ),
      note: notes.length > 0 ? notes.join(' ') : null,
      ...leftOut,
    };
  }

  private documentsOn(context: AgentToolContext): boolean {
    return isModuleEnabled(context.enabledModules, 'documents');
  }

  /** The files in Documents this member may see: none with Documents off. */
  private async inDocuments(
    kind: Kind,
    words: readonly string[],
    context: AgentToolContext,
  ): Promise<FoundFile[]> {
    const { chapterId, userId, timeZone } = context;
    if (!this.documentsOn(context)) return [];
    const library = await this.documents.findByChapter(chapterId, userId);
    return library
      .filter((doc) => doc.chapter_id === chapterId && isOfKind(doc, kind))
      .map((doc) => {
        const missing = wordsMissing(doc, words);
        return {
          score: titleScore(doc.title, words),
          missing,
          at: doc.created_at,
          documentId: doc.id,
          source: (readable) => ({
            source: documentSource(doc, {
              readable: readable.has(doc.id),
              userId,
              timeZone,
            }),
            entities: [],
          }),
        };
      });
  }

  /** The files posted in the channels this member can open. */
  private async inChannels(
    kind: Kind,
    words: readonly string[],
    context: AgentToolContext,
  ): Promise<ChatFiles> {
    const { chapterId, userId, timeZone } = context;
    const reader = { chapterId, userId };
    if (kind === 'image') {
      return { files: [], withheld: [], unread: 'pictures' };
    }
    const channels = new Map(
      (await this.scope.openChannels(context)).map((channel) => [
        channel.id,
        channel,
      ]),
    );
    const found = await this.catchUp.findFiles(
      reader,
      [...channels.keys()],
      words,
      CHAT_FILES_READ,
    );
    const rows = found.messages
      .map((row) => ({
        ...row,
        files: row.files.filter((name) =>
          isOfKind(
            { content_type: null, storage_path: name, drive_file_id: null },
            kind,
          ),
        ),
      }))
      .filter((row) => row.files.length > 0);
    const rowOf = new Map(rows.map((row) => [row.id, row]));
    const { messages, withheld, chatOff } = await this.catchUp.readableAmong(
      reader,
      rows,
    );
    if (chatOff) return { files: [], withheld: [], unread: 'off' };
    const roles = await this.scope.authorRoles(
      context,
      messages.map((message) => message.senderId),
    );
    const files = messages.flatMap((message): FoundFile[] => {
      const row = rowOf.get(message.id);
      const channel = channels.get(row?.channel_id ?? '');
      if (!row || !channel) return [];
      // What was said with a file can hold the rest of its name: "for
      // parking", on "Fall roster.xlsx". A file whose own name has none of
      // the words is `search_messages`' to find, by what was said with it.
      const missing = notIn([...row.files, message.content], words);
      return [
        {
          score: titleScore(row.files.join(' '), words),
          missing,
          at: message.createdAt,
          documentId: null,
          source: () =>
            messageSource(
              { ...message, files: row.files },
              channel,
              timeZone,
              roles,
            ),
        },
      ];
    });
    return {
      files,
      // Only one that has the whole name: a count of every near name nobody
      // may read says nothing about the file asked for.
      withheld: words.length
        ? withheld.filter(
            ({ id }) => notIn(rowOf.get(id)?.files ?? [], words).length === 0,
          )
        : [],
      unread: found.cut ? 'older' : null,
    };
  }
}

/** One file in Documents, as the model reads it. */
function documentSource(
  doc: ChapterDocument,
  about: {
    readable: boolean;
    userId: string;
    timeZone: string;
  },
): AgentSource {
  const { userId, timeZone } = about;
  const facts = [
    `${KIND_WORDS[documentFileKind(doc)]}`,
    doc.document_type ? `filed as ${flat(doc.document_type, 60)}` : null,
    doc.folder ? `in the ${flat(doc.folder, 80)} folder` : null,
    doc.drive_file_id
      ? `copied from Google Drive on ${longDay(doc.created_at, timeZone)}`
      : `uploaded ${longDay(doc.created_at, timeZone)}${doc.uploaded_by === userId ? ' by the member asking' : ''}`,
  ].filter(Boolean);
  return {
    id: `document:${doc.id}`,
    kind: 'document',
    title: doc.title,
    detail: null,
    date: doc.created_at,
    target: { type: 'document', document_id: doc.id, page: null },
    text: [
      `File named: ${flat(doc.title, FILE_NAME_MAX)}`,
      `${facts.join(', ')}.`,
      about.readable
        ? 'Frapp has its text: read_document with this id reads it.'
        : 'Frapp does not have its text (a format it does not read, a scan, or a file still being read), so its contents cannot be read here. Say the file exists, by name, and that you cannot read what is in it.',
    ].join('\n'),
    chat: false,
    authorIds: [],
    audience: { type: 'document', id: doc.id },
  };
}
