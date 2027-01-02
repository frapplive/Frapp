import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OfficeFileType } from '@repo/validation';
import {
  OFFICE_CONVERTER,
  OFFICE_CONVERTER_MAX_BYTES,
  type IOfficeConverter,
} from '#domain/adapters/office-converter.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { documentPreviewPath } from '#domain/constants/storage';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * What a viewer draws for a Word, Excel or PowerPoint file: the PDF copy, that
 * it is on its way (ask again), that there will be none, or that making it
 * failed. A failure is an answer and not an error, because the apps send a read
 * that errors again by themselves, which would start it over with nobody told.
 */
export type OfficePreview =
  | { state: 'ready'; url: string }
  | { state: 'converting' | 'none' | 'failed'; url: null };

type Outcome = 'ready' | 'none' | 'failed';

/** A stored file to show, once the caller has checked who may see it. */
export interface StoredFile {
  bucket: string;
  storagePath: string;
  /** Null for a file that isn't Word, Excel or PowerPoint, which has no copy. */
  type: OfficeFileType | null;
  /** What it is, for the log: `Document <id>`. */
  label: string;
  /** Whether a row still names this path. */
  stillThere: () => Promise<boolean>;
}

/** A file waiting for its copy, or being copied. */
type Conversion = StoredFile & {
  type: OfficeFileType;
  converter: IOfficeConverter;
};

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
 * Chapter documents and backwork drafts share one instance
 * (`OfficePreviewModule`), because {@link AT_ONCE} counts for the whole API.
 * Whoever deletes or replaces a file deletes its copy (`documentObjectPaths`).
 *
 * What is under way lives in memory. A second API instance, as during a
 * deploy, may convert a file again and store the same copy over the first.
 */
@Injectable()
export class OfficePreviewService {
  private readonly logger = new Logger(OfficePreviewService.name);
  private readonly underWay = new Map<string, Promise<Outcome>>();
  private readonly hasNone = new Set<string>();
  /** Conversions that failed with nobody told yet, and when. */
  private readonly failed = new Map<string, number>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
    @Inject(OFFICE_CONVERTER)
    private readonly converter: IOfficeConverter | null,
  ) {}

  async open(file: StoredFile): Promise<OfficePreview> {
    const { type } = file;
    if (!type) return { state: 'none', url: null };
    const key = keyOf(file);
    if (this.hasNone.has(key)) return { state: 'none', url: null };
    if (this.justFailed(key)) return { state: 'failed', url: null };

    let conversion = this.underWay.get(key);
    if (!conversion) {
      const url = await this.signedCopy(file);
      if (url) return { state: 'ready', url };
      if (!this.converter) return { state: 'none', url: null };
      conversion = this.start({ ...file, type, converter: this.converter });
    }
    const outcome = await settledWithin(conversion, WAIT_MS);
    if (outcome === null) return { state: 'converting', url: null };
    if (outcome === 'none') return { state: 'none', url: null };
    if (outcome === 'failed') {
      this.failed.delete(key);
      return { state: 'failed', url: null };
    }
    const url = await this.signedCopy(file);
    // Gone again only when the file was deleted or replaced meanwhile.
    return url ? { state: 'ready', url } : { state: 'none', url: null };
  }

  /** Whether its conversion failed a moment ago. Asking uses the answer up. */
  private justFailed(key: string): boolean {
    const at = this.failed.get(key);
    this.failed.delete(key);
    return at !== undefined && Date.now() - at < FAILURE_LASTS_MS;
  }

  /** A link to the copy, or null when there is none yet. */
  private async signedCopy({
    bucket,
    storagePath,
  }: StoredFile): Promise<string | null> {
    const copy = documentPreviewPath(storagePath);
    const urls = await this.storage.getSignedDownloadUrls(bucket, [copy]);
    return urls[copy] ?? null;
  }

  /** One conversion a file, however many people open it. Never rejects. */
  private start(job: Conversion): Promise<Outcome> {
    const key = keyOf(job);
    const already = this.underWay.get(key);
    if (already) return already;
    const conversion = this.inTurn(() => this.convert(job)).then((outcome) => {
      this.underWay.delete(key);
      if (outcome === 'none') remember(this.hasNone, key);
      if (outcome === 'failed') this.failed.set(key, Date.now());
      return outcome;
    });
    this.underWay.set(key, conversion);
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
          message: `${job.label}: couldn't make its preview`,
          error,
        });
        return 'failed';
      }
    }
  }

  private async makeCopy(job: Conversion): Promise<Outcome> {
    const { bucket, storagePath, type, converter } = job;
    const copy = documentPreviewPath(storagePath);
    // Asked first, so a backwork file four times over the limit is never read
    // into memory only to be refused.
    const stored = await this.storage.statObject(bucket, storagePath);
    if ((stored?.sizeBytes ?? 0) > OFFICE_CONVERTER_MAX_BYTES) return 'none';
    const file = await this.storage.downloadFile(bucket, storagePath);
    // Deleted or replaced since it was opened. An earlier try may have stored
    // the copy and then failed to remove it.
    if (!file) {
      await this.storage.deleteFile(bucket, copy);
      return 'none';
    }
    const pdf = await converter.convert(file, type);
    if (!pdf) return 'none';
    await this.storage.uploadFile(bucket, copy, pdf, 'application/pdf');
    // Whoever deletes or replaces a file deletes its copy too, but one stored
    // after they did would outlive the file.
    if (await job.stillThere()) return 'ready';
    await this.storage.deleteFile(bucket, copy);
    return 'none';
  }
}

function keyOf(file: StoredFile): string {
  return `${file.bucket}/${file.storagePath}`;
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
