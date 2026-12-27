export const REPORT_PDF_RENDERER = 'REPORT_PDF_RENDERER';

/** One table column, mirroring the CSV column descriptors in report-columns.ts. */
export interface ReportPdfColumn {
  key: string;
  header: string;
  /**
   * Relative width weight. Columns share the usable page width in proportion to
   * their weight; omitted weights count as 1. Lets a free-text column (service
   * descriptions) take the room a date column does not need.
   */
  weight?: number;
}

/** Chapter identity rendered into the header band, per spec/behavior/reports.md. */
interface ReportPdfBranding {
  chapterName: string;
  university: string;
  /**
   * Raw logo bytes, or null when the chapter never uploaded one. The renderer
   * treats an unusable logo as absent rather than failing the export — a broken
   * image must not cost an officer their report.
   *
   * Bytes only, deliberately: the renderer sniffs the magic bytes rather than
   * trusting a stored content type, because the object was uploaded through a
   * signed URL where the client chose its own header.
   */
  logo?: { bytes: Uint8Array } | null;
}

export interface ReportPdfDocument {
  /** Report title, e.g. "Attendance Report". */
  title: string;
  /** Scope line under the title, e.g. "2026-01-01 – 2026-05-31 · All members". */
  subtitle?: string;
  /** ISO timestamp stamped into the footer. */
  generatedAt: string;
  columns: ReportPdfColumn[];
  rows: Record<string, unknown>[];
  branding: ReportPdfBranding;
}

export interface IReportPdfRenderer {
  /** Render a paginated, branded PDF and return the encoded bytes. */
  render(document: ReportPdfDocument): Promise<Uint8Array>;
}

export const SIGN_UP_PAGE_RENDERER = 'SIGN_UP_PAGE_RENDERER';

/** A form's QR code on one letter page, to print and put up (#9148). */
export interface SignUpPage {
  chapterName: string;
  /** Empty for a chapter with none. */
  school: string;
  /** Over the link: "Scan to sign up for rush". */
  line: string;
  /** What the code opens. */
  url: string;
  /** The same, as somebody types it. */
  link: string;
  /** Where this code is for, small in the corner, or null for the form's own. */
  place: string | null;
  /** The chapter's color, and what is read on it. */
  accent: { primary: string; onPrimary: string };
  /** In the middle of the code: the chapter's photo, else its letters. */
  mark: { letters: string; logo: { bytes: Uint8Array } | null };
}

export interface ISignUpPageRenderer {
  render(page: SignUpPage): Promise<Uint8Array>;
}
