import { requireWebView } from "./webview-module";
import { createIsolatedModule } from "./isolated-module";
import type { WebViewModule } from "./webview-types";

export type {
  WebViewComponent,
  WebViewHandle,
  WebViewMessageEvent,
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
 * Only four things load in it: the three video players (see
 * `stayOnPlayer` and `PLAYER_WEBVIEW_SETTINGS` in
 * `lib/chat/video-player.ts`, which keep the WebView's top frame on the
 * video's own player page; used by today's `components/chat/
 * link-preview-card.tsx` and the new look's `frapp/chat/link-preview.tsx`), and three static pages of our own, held
 * in place by `lib/own-page.ts`: the PDF viewer
 * (`frapp/resources/pdf-file.tsx`, 3C8, #7300), the house
 * (`frapp/house/house.tsx`), and the page nobody sees that reads the files of
 * a Backwork upload (`frapp/resources/backwork-reader.tsx`). Don't
 * render arbitrary web content in it: Android's WebView shares a
 * FileProvider authority with Stripe (#6430), reached only from a page's
 * `<input type="file">` chooser. None of these pages has one, and our own
 * have no links either.
 */
const webView = createIsolatedModule<WebViewModule>({
  packageName: "react-native-webview",
  whenUnavailable:
    "video links open in the browser, PDFs in the share sheet, backwork can't be added, and the house is a still picture.",
  load: requireWebView,
});

export const loadWebView = webView.load;
export const setWebViewLoaderForTests = webView.setLoaderForTests;
