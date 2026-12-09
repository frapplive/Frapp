import type { ComponentType, Ref } from "react";
import type { StyleProp, ViewStyle } from "react-native";

/**
 * The part of `react-native-webview`'s `WebView` the app uses, declared
 * structurally: a `typeof import("react-native-webview")` here would put the
 * package back in the web graph (`spec/ui/mobile/README.md` § Run paths).
 */
export interface WebViewNavigation {
  url: string;
  /** iOS sets it on every request; Android asks only for the top frame. */
  isTopFrame?: boolean;
}

/** What `onMessage` hands back: the page's `postMessage` string. */
export interface WebViewMessageEvent {
  nativeEvent: { data: string };
}

/** The handle a ref gets: the PDF viewer hands its page the file's bytes. */
export interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

export interface WebViewProps {
  ref?: Ref<WebViewHandle>;
  /**
   * A page by its address (a video's player), or our own page as a string
   * with the origin it runs under (the PDF viewer, `lib/pdf-viewer`).
   */
  source:
    | { uri: string; headers?: Record<string, string> }
    | { html: string; baseUrl?: string };
  onMessage?: (event: WebViewMessageEvent) => void;
  /** iOS: the page's process was killed (memory); the page is blank. */
  onContentProcessDidTerminate?: () => void;
  /** Android: the same, for the renderer process. */
  onRenderProcessGone?: () => void;
  javaScriptEnabled?: boolean;
  showsVerticalScrollIndicator?: boolean;
  setBuiltInZoomControls?: boolean;
  setDisplayZoomControls?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  originWhitelist?: string[];
  onShouldStartLoadWithRequest?: (request: WebViewNavigation) => boolean;
  allowsInlineMediaPlayback?: boolean;
  allowsFullscreenVideo?: boolean;
  mediaPlaybackRequiresUserAction?: boolean;
  javaScriptCanOpenWindowsAutomatically?: boolean;
  setSupportMultipleWindows?: boolean;
  allowFileAccess?: boolean;
  allowFileAccessFromFileURLs?: boolean;
  allowUniversalAccessFromFileURLs?: boolean;
  incognito?: boolean;
  bounces?: boolean;
  scrollEnabled?: boolean;
}

export type WebViewComponent = ComponentType<WebViewProps>;

/** What the package's entry exports that the app reads. */
export interface WebViewModule {
  WebView: WebViewComponent;
}
