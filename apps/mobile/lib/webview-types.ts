import type { ComponentType } from "react";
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

export interface WebViewProps {
  source: { uri: string; headers?: Record<string, string> };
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
