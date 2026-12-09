import { requireViewerHtml } from "./viewer-html-module";

/**
 * The phone's PDF viewer page (3C8, #7300), built by
 * `scripts/build-pdf-viewer.cjs`: pdf.js in our own HTML, which the
 * resource file screen draws in the WebView. Null on web, and in tests.
 */
let cached: string | null | undefined;

export function viewerHtml(): string | null {
  if (cached === undefined) {
    try {
      cached = requireViewerHtml();
    } catch {
      cached = null;
    }
  }
  return cached;
}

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
