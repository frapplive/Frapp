import { TurboModuleRegistry } from "react-native";
import type { WebViewModule } from "./webview-types";

/**
 * iOS/Android half of the WebView loader split; see `lib/webview.ts`. A
 * store build from before #6431 has no native WebView, so the package is not
 * required at all there: its entry calls `TurboModuleRegistry.getEnforcing`,
 * which throws at import without one.
 */
export function requireWebView(): WebViewModule | null {
  if (TurboModuleRegistry.get("RNCWebViewModule") == null) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("react-native-webview") as WebViewModule;
}
