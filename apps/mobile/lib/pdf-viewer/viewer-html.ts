import { requireReaderHtml, requireViewerHtml } from "./viewer-html-module";

/** A page is read once, and is null where it can't be. */
function once(read: () => string | null): () => string | null {
  let cached: string | null | undefined;
  return () => {
    if (cached === undefined) {
      try {
        cached = read();
      } catch {
        cached = null;
      }
    }
    return cached;
  };
}

/**
 * The phone's PDF viewer page (3C8, #7300), built by
 * `scripts/build-pdf-viewer.cjs`: pdf.js in our own HTML, which the
 * resource file screen draws in the WebView. Null on web, and in tests.
 */
export const viewerHtml = once(requireViewerHtml);

/**
 * The hidden page Backwork's upload reads files in
 * (`lib/backwork/reader.ts`), built with the viewer so the two share pdf.js.
 */
export const readerHtml = once(requireReaderHtml);

/** The page with the screen's colours, set before it draws. */
export function themedViewerHtml(
  html: string,
  theme: { background: string; padBottom: number },
): string {
  const css = `:root{--page-bg:${cssColor(theme.background)};--pad-bottom:${Math.max(0, Math.round(theme.padBottom))}px;}`;
  return html.replace("/*FRAPP_THEME*/", css);
}

/** A token's colour as CSS, refusing anything that could close the rule. */
function cssColor(value: string): string {
  return /^[#a-zA-Z0-9(),.\s%]+$/.test(value) ? value : "transparent";
}

/**
 * The address the page is given as its own. It is never fetched: the page's
 * policy refuses every request and `onShouldStartLoadWithRequest` refuses
 * every navigation. pdf.js needs a real origin for its module worker, which
 * an opaque `about:blank` page can't start. `.invalid` never resolves
 * (RFC 2606).
 */
export const VIEWER_BASE_URL = "https://pdf-viewer.frapp.invalid/";
/** The reader's, its own so neither page can reach the other. */
export const READER_BASE_URL = "https://backwork-reader.frapp.invalid/";
