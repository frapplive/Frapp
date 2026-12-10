/**
 * iOS/Android half of the viewer page's split (`viewer-html.ts`). Required
 * on first use, so the page's 2.4 MB string is read only when a PDF opens.
 */
export function requireViewerHtml(): string | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const page = require("./viewer-html.generated") as {
    PDF_VIEWER_HTML?: string;
  };
  return page.PDF_VIEWER_HTML ?? null;
}
