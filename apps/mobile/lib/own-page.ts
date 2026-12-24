import type { WebViewNavigation, WebViewProps } from "./webview-types";

/**
 * How a WebView is held to one page of our own, given as a string (the PDF
 * viewer, the house): no file access, no new windows, nothing kept, and no
 * navigation away. The page's own policy refuses it the network.
 *
 * The whitelist is left open so that `stayOn` is the one gate. The library
 * hands a request off the whitelist straight to the OS (`Linking.openURL`),
 * any scheme, before asking the app, and it matches the whitelist against
 * the origin, which `baseUrl`'s slash would never match.
 */
export function ownPage(html: string, baseUrl: string): WebViewProps {
  return {
    source: { html, baseUrl },
    originWhitelist: ["*"],
    onShouldStartLoadWithRequest: stayOn(baseUrl),
    javaScriptEnabled: true,
    javaScriptCanOpenWindowsAutomatically: false,
    setSupportMultipleWindows: false,
    allowFileAccess: false,
    allowFileAccessFromFileURLs: false,
    allowUniversalAccessFromFileURLs: false,
    incognito: true,
  };
}

/**
 * Only the page itself may load. `baseUrl` is under `.invalid`, which never
 * resolves (RFC 2606), so it is an origin and never an address.
 */
export const stayOn =
  (baseUrl: string) =>
  (request: WebViewNavigation): boolean =>
    request.url === baseUrl || request.url === "about:blank";
