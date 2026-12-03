import { Injectable } from '@nestjs/common';
import { documentFileKind } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import { ChapterDocumentService } from '../../../chapter-document.service';
import { CorpusRetrievalService } from '../../../corpus/corpus-retrieval.service';
import type {
  AgentReadTool,
  AgentSource,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import { fitSources, flat, longDay, nothing } from './conversation-lines';
import { DOCUMENT_SOURCE_TYPE } from './search-records.tool';

/** Files one result lists. */
const LISTED = 15;
/** Words of the query looked up in the database, longest first. */
const LOOKUP_WORDS = 3;
const TITLE_MAX = 160;

const KINDS = ['any', 'pdf', 'word', 'spreadsheet', 'slides', 'image'] as const;
type Kind = (typeof KINDS)[number];

const input = z.object({
  name: z
    .string()
    .max(160)
    .default('')
    .describe(
      'Words from the file\'s name ("housing tasks"). Empty lists the newest files, for "the file I just uploaded".',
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

/**
 * The words of a name, lowercase, each cut to its stem: two or more letters
 * or digits, a plural's last s dropped ("rosters" finds "Fall Roster").
 * A name with no such word ("W-9", "5") is looked up whole.
 */
export function nameWords(text: string): string[] {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).map(
    (word) =>
      word.length > 4 && word.endsWith('s') && !word.endsWith('ss')
        ? word.slice(0, -1)
        : word,
  );
  const whole = text.trim().toLowerCase();
  return (words.length ? words : whole ? [whole] : []).filter(
    (word, index, all) => all.indexOf(word) === index,
  );
}

/**
 * How well a title matches the words: ten for each word inside it, as the
 * database lookup and Documents' search match ("laws" in "Bylaws",
 * "schedule" in "RushSchedule"), and one more for each that starts one of
 * its words, so "Housing Tasks" ranks above "Warehousing tasks".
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
 * The chapter's library looked up by the words of a file's title, through
 * the lookup Documents' list uses (`ChapterDocumentService.findByChapter`,
 * a match anywhere in the title), which returns only the files this member
 * may see. It lists every file, read or not, and says for each whether Frapp
 * holds its text: a file the index could not read (a format it doesn't
 * read, or a scan; `spec/architecture/README.md` § 13 lists what it reads)
 * has no passages, so `search_records` can never find it, and Ask would
 * otherwise say a file the member is looking at does not exist (#6666).
 */
@Injectable()
export class FindDocumentsTool implements AgentReadTool<Args> {
  readonly name = 'find_documents';
  readonly description =
    "Finds files in the chapter's Documents by their name, or lists the newest ones, with each file's format, folder and upload date, and whether Frapp can read what is in it. Use it whenever the member names a file or says they just uploaded one; read_document then reads one Frapp can read.";
  readonly reading = 'Looking through Documents';
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'documents';
  readonly effect = 'read' as const;
  readonly input = input;

  constructor(
    private readonly documents: ChapterDocumentService,
    private readonly retrieval: CorpusRetrievalService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, timeZone } = context;
    const words = nameWords(args.name);
    const lookups = [...words]
      .sort((a, b) => b.length - a.length)
      .slice(0, LOOKUP_WORDS);
    const found = new Map<string, ChapterDocument>();
    const lists = await Promise.all(
      (lookups.length ? lookups : ['']).map((word) =>
        this.documents.findByChapter(
          chapterId,
          userId,
          word ? { search: word } : undefined,
        ),
      ),
    );
    for (const doc of lists.flat()) {
      if (doc.chapter_id === chapterId) found.set(doc.id, doc);
    }

    const matching = [...found.values()]
      .filter((doc) => isOfKind(doc, args.kind))
      .map((doc) => ({ doc, score: titleScore(doc.title, words) }))
      .filter(({ score }) => words.length === 0 || score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || b.doc.created_at.localeCompare(a.doc.created_at),
      );
    const ranked = matching.slice(0, LISTED).map(({ doc }) => doc);
    if (ranked.length === 0) {
      const ofKind =
        args.kind === 'any' ? '' : ` that is ${KIND_WORDS[args.kind]}`;
      return nothing(
        chapterId,
        words.length
          ? `No file you can open in Documents${ofKind} has a name with those words. Try fewer or other words from its name.`
          : `There is no file in Documents${ofKind} that you can open.`,
      );
    }

    const readable = await this.retrieval.indexedAmong(
      chapterId,
      DOCUMENT_SOURCE_TYPE,
      ranked.map((doc) => doc.id),
    );
    const fitted = fitSources(
      ranked.map((doc): AgentSource => {
        const kind = documentFileKind(doc);
        const title = flat(doc.title, TITLE_MAX);
        const facts = [
          `${KIND_WORDS[kind]}`,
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
            `File named: ${title}`,
            `${facts.join(', ')}.`,
            readable.has(doc.id)
              ? 'Frapp has its text: read_document with this id reads it.'
              : 'Frapp does not have its text (a format it does not read, a scan, or a file still being read), so its contents cannot be read here. Say the file exists, by name, and that you cannot read what is in it.',
          ].join('\n'),
          chat: false,
          authorIds: [],
          audience: { type: 'document', id: doc.id },
        };
      }),
    );
    return {
      chapterId,
      sources: fitted.sources,
      entities: [],
      note:
        matching.length > ranked.length || fitted.dropped > 0
          ? 'More files matched than are listed here: the closest names first, then the newest. Add words from the name to narrow it.'
          : null,
      leftOutMessages: 0,
    };
  }
}
