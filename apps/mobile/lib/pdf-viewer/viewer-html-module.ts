/**
 * Web / default half of the viewer page's split (`viewer-html.ts`): the web
 * export has no WebView to draw it in, so it never carries the 2.4 MB page.
 */
export function requireViewerHtml(): string | null {
  return null;
}
