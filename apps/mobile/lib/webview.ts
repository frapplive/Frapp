import { requireWebView } from "./webview-module";
import { createIsolatedModule } from "./isolated-module";
import type { WebViewModule } from "./webview-types";

export type {
  WebViewComponent,
  WebViewModule,
  WebViewNavigation,
  WebViewProps,
} from "./webview-types";

/**
 * Isolation module for `react-native-webview` (#6410), which plays a chat
 * video link's provider player in the row.
 *
 * Expo Go ships the package, but a store build from before #6431 has no
 * native WebView while it still takes over-the-air JavaScript, and the web
 * export can't evaluate it. So it is reached only through this file, behind
 * the platform split in `webview-module.ts` / `webview-module.native.ts`, and
 * a caller without it opens the link in the in-app browser instead.
 *
 * Only the three video players load in it: see `LinkPreviewVideo` and
 * `stayOnPlayer` in `components/chat/link-preview-card.tsx`, which keep the
 * WebView's top frame on the video's own player page. Don't render
 * arbitrary web content in it: Android's WebView shares a FileProvider
 * authority with Stripe (#6430).
 */
const webView = createIsolatedModule<WebViewModule>({
  packageName: "react-native-webview",
  whenUnavailable: "video links open in the browser.",
  load: requireWebView,
});

export const loadWebView = webView.load;
export const setWebViewLoaderForTests = webView.setLoaderForTests;
