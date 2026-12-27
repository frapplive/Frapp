import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  REPORT_PDF_RENDERER,
  type IReportPdfRenderer,
  type ReportPdfColumn,
} from '#domain/adapters/pdf.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  REPORT_TITLES,
  type ReportKind,
} from '#domain/constants/report-columns';
import {
  loadChapterLogo,
  REPORT_URL_TTL_SECONDS,
  storeChapterPdf,
} from './chapter-pdf';
import { REPORT_MAX_ROWS } from './report.service';
import { NotFoundError } from '#domain/errors/domain-error';

export interface ReportExportResult {
  /** Signed, time-limited download URL. Never a public object URL. */
  url: string;
  /** ISO timestamp at which `url` stops working. */
  expires_at: string;
  expires_in: number;
  /** Suggested download filename for the browser. */
  filename: string;
  /** Bucket-relative object path, for support/debugging. */
  storage_path: string;
  row_count: number;
  /**
   * True when the report hit the row ceiling and the document is **not** a
   * complete record. `row_count` describes what was printed either way, so it
   * cannot answer this on its own.
   */
  truncated: boolean;
  /** The ceiling `truncated` refers to. */
  row_limit: number;
  /**
   * What was cut, when the row count alone does not say it — a roster whose
   * balances were summed from a truncated read is the right length, so
   * `row_limit` on its own would describe a cut the document never took.
   * Absent when the row count is the whole story.
   */
  truncation_note?: string;
}

@Injectable()
export class ReportExportService {
  private readonly logger = new Logger(ReportExportService.name);

  constructor(
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
    @Inject(REPORT_PDF_RENDERER) private readonly renderer: IReportPdfRenderer,
  ) {}

  /**
   * Render `rows` into a branded PDF and hand back a one-hour signed URL to it
   * (`storeChapterPdf`).
   */
  async exportPdf(
    chapterId: string,
    kind: ReportKind,
    columns: ReportPdfColumn[],
    rows: Record<string, unknown>[],
    subtitle?: string,
    truncated = false,
    rowLimit: number = REPORT_MAX_ROWS,
    truncationNote?: string,
  ): Promise<ReportExportResult> {
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found');

    const generatedAt = new Date();
    const bytes = await this.renderer.render({
      title: REPORT_TITLES[kind],
      subtitle,
      generatedAt:
        generatedAt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      columns,
      rows,
      branding: {
        chapterName: chapter.name,
        university: chapter.university,
        logo: await loadChapterLogo(
          this.storage,
          this.logger,
          chapter.logo_path,
        ),
      },
    });

    const day = generatedAt.toISOString().slice(0, 10);
    const filename = `frapp-${kind}-report-${day}.pdf`;
    const { url, expires_at, storage_path } = await storeChapterPdf(
      this.storage,
      chapterId,
      { kind, bytes, downloadAs: filename },
      generatedAt,
    );

    return {
      url,
      expires_at,
      expires_in: REPORT_URL_TTL_SECONDS,
      filename,
      storage_path,
      row_count: rows.length,
      truncated,
      row_limit: rowLimit,
      truncation_note: truncationNote,
    };
  }
}
