import { Inject, Injectable, Logger } from '@nestjs/common';
import { officeFileType, type OfficeFileType } from '@repo/validation';
import {
  OFFICE_CONVERTER,
  type IOfficeConverter,
} from '#domain/adapters/office-converter.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  DOCUMENTS_BUCKET,
  documentPreviewPath,
} from '#domain/constants/storage';
import { isDocumentFile } from '#domain/entities/chapter-document.entity';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ChapterDocumentService } from './chapter-document.service';

/**
 * What a viewer draws for a Word, Excel or PowerPoint file: the PDF copy, that
 * it is on its way (ask again), that there will be none, or that making it
 * failed. A failure is an answer and not an error, because the apps send a read
 * that errors again by themselves, which would start it over with nobody told.
 */
export type DocumentPreview =
  | { state: 'ready'; url: string }
  | { state: 'converting' | 'none' | 'failed'; url: null };

type Outcome = 'ready' | 'none' | 'failed';

/** A file waiting for its copy, or being copied. */
interface Conversion {
  documentId: string;
  chapterId: string;
  storagePath: string;
  type: OfficeFileType;
  converter: IOfficeConverter;
}

/** The converter runs two copies of itself at most (`deploy-office-converter.mjs`). */
const AT_ONCE = 2;
/** A request waits this long for a conversion, so most answer in one and none is slow. */
const WAIT_MS = 1_000;
const TRIES = 2;
const RETRY_AFTER_MS = 2_000;
/** A failure is told only to whoever was waiting for it: later, asking starts again. */
const FAILURE_LASTS_MS = 10_000;
/** Files known to have no copy: the newest. */
const REMEMBERED = 1_000;

/**
 * Shows Word, Excel and PowerPoint files in place (#3889;
 * `spec/behavior/chapter-docs.md` § Preview). The first person to open one
 * waits a few seconds while it becomes a PDF; the copy is then kept beside the
 * file, so everyone after them opens it like any PDF.
 *
 * What is under way lives in memory. A second API instance, as during a
 * deploy, may convert a file again and store the same copy over the first.
 */
@Injectable()
export class DocumentPreviewService {
  private readonly logger = new Logger(DocumentPreviewService.name);
  private readonly underWay = new Map<string, Promise<Outcome>>();
  private readonly hasNone = new Set<string>();
  /** Conversions that failed with nobody told yet, and when. */
  private readonly failed = new Map<string, number>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly documents: ChapterDocumentService,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documentRepo: IChapterDocumentRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
    @Inject(OFFICE_CONVERTER)
    private readonly converter: IOfficeConverter | null,
  ) {}

  async open(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<DocumentPreview> {
    const document = await this.documents.visibleDocument(
      id,
      chapterId,
      userId,
    );
    const type = isDocumentFile(document) ? officeFileType(document) : null;
    if (!type || !isDocumentFile(document)) {
      return { state: 'none', url: null };
    }
    const storagePath = document.storage_path;
    if (this.hasNone.has(storagePath)) return { state: 'none', url: null };
    if (this.justFailed(storagePath)) return { state: 'failed', url: null };

    let conversion = this.underWay.get(storagePath);
    if (!conversion) {
      const url = await this.signedCopy(storagePath);
      if (url) return { state: 'ready', url };
      if (!this.converter) return { state: 'none', url: null };
      conversion = this.start({
        documentId: id,
        chapterId,
        storagePath,
        type,
        converter: this.converter,
      });
    }
    const outcome = await settledWithin(conversion, WAIT_MS);
    if (outcome === null) return { state: 'converting', url: null };
    if (outcome === 'none') return { state: 'none', url: null };
    if (outcome === 'failed') {
      this.failed.delete(storagePath);
      return { state: 'failed', url: null };
    }
    const url = await this.signedCopy(storagePath);
    // Gone again only when the file was deleted or replaced meanwhile.
    return url ? { state: 'ready', url } : { state: 'none', url: null };
  }

  /** Whether its conversion failed a moment ago. Asking uses the answer up. */
  private justFailed(storagePath: string): boolean {
    const at = this.failed.get(storagePath);
    this.failed.delete(storagePath);
    return at !== undefined && Date.now() - at < FAILURE_LASTS_MS;
  }

  /** A link to the copy, or null when there is none yet. */
  private async signedCopy(storagePath: string): Promise<string | null> {
    const copy = documentPreviewPath(storagePath);
    const urls = await this.storage.getSignedDownloadUrls(DOCUMENTS_BUCKET, [
      copy,
    ]);
    return urls[copy] ?? null;
  }

  /** One conversion a file, however many people open it. Never rejects. */
  private start(job: Conversion): Promise<Outcome> {
    const already = this.underWay.get(job.storagePath);
    if (already) return already;
    const conversion = this.inTurn(() => this.convert(job)).then((outcome) => {
      this.underWay.delete(job.storagePath);
      if (outcome === 'none') remember(this.hasNone, job.storagePath);
      if (outcome === 'failed') this.failed.set(job.storagePath, Date.now());
      return outcome;
    });
    this.underWay.set(job.storagePath, conversion);
    return conversion;
  }

  /** Runs `work` once fewer than {@link AT_ONCE} others are running, in the order asked. */
  private async inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= AT_ONCE) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      return await work();
    } finally {
      // The place goes straight to the next in line, so nobody slips in between.
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }

  private async convert(job: Conversion): Promise<Outcome> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.makeCopy(job);
      } catch (error) {
        if (attempt < TRIES) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
          continue;
        }
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'document-preview',
          message: `Document ${job.documentId}: couldn't make its preview`,
          error,
        });
        return 'failed';
      }
    }
  }

  private async makeCopy(job: Conversion): Promise<Outcome> {
    const { documentId, chapterId, storagePath, type, converter } = job;
    const copy = documentPreviewPath(storagePath);
    const file = await this.storage.downloadFile(DOCUMENTS_BUCKET, storagePath);
    // Deleted or replaced since it was opened. An earlier try may have stored
    // the copy and then failed to remove it.
    if (!file) {
      await this.storage.deleteFile(DOCUMENTS_BUCKET, copy);
      return 'none';
    }
    const pdf = await converter.convert(file, type);
    if (!pdf) return 'none';
    await this.storage.uploadFile(
      DOCUMENTS_BUCKET,
      copy,
      pdf,
      'application/pdf',
    );
    // Whoever deletes or replaces a file deletes its copy too, but one stored
    // after they did would outlive the file.
    const row = await this.documentRepo.findById(documentId, chapterId);
    if (row?.storage_path === storagePath) return 'ready';
    await this.storage.deleteFile(DOCUMENTS_BUCKET, copy);
    return 'none';
  }
}

/** Adds to a set that keeps only its newest entries. */
function remember(set: Set<string>, value: string): void {
  set.add(value);
  if (set.size > REMEMBERED) {
    const [oldest] = set;
    set.delete(oldest);
  }
}

/** What `work` came to, or null when it takes longer than `ms`. */
async function settledWithin<T>(
  work: Promise<T>,
  ms: number,
): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
