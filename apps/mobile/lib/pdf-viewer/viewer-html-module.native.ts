/**
 * iOS/Android half of the pdf.js pages' split (`viewer-html.ts`). Required
 * on first use, so their 2.9 MB is read only when a file opens.
 */
type Pages = typeof import("./viewer-html.generated");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pages = () => require("./viewer-html.generated") as Partial<Pages>;

export const requireViewerHtml = (): string | null =>
  pages().PDF_VIEWER_HTML ?? null;

export const requireReaderHtml = (): string | null =>
  pages().BACKWORK_READER_HTML ?? null;
