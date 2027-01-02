import type { WebViewModule } from "./webview-types";

/**
 * Web / default half of the WebView loader split (`lib/webview.ts`). Same
 * reason as `notifications/push-module.ts`: `expo export --platform web`
 * evaluates a `require` at bundle time, and `react-native-webview` reads its
 * native module at import. This file never names the package.
 */
export function requireWebView(): WebViewModule | null {
  return null;
}
