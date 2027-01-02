/**
 * Web / default half of the pdf.js pages' split (`viewer-html.ts`): the web
 * export has no WebView to draw them in, so it never carries their 2.9 MB.
 */
export const requireViewerHtml = (): string | null => null;
export const requireReaderHtml = (): string | null => null;
