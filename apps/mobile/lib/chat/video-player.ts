import {
  PRODUCTION_APP_ORIGIN,
  videoEmbedIsPlayerPage,
  type VideoEmbed,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import type { WebViewNavigation } from "@/lib/webview";

/**
 * The page the player is loaded as coming from. YouTube's player refuses to
 * play (error 153) for a page that sends no referrer, which a WebView's first
 * load otherwise is; this is the web app, where the same player runs.
 */
export const PLAYER_REFERRER = `${PRODUCTION_APP_ORIGIN}/`;

/**
 * Whether the player's WebView may load a request (#6430: it shows only the
 * player).
 *
 * - At the top, only the video's own player page (`videoEmbedIsPlayerPage`).
 *   Any other `https` page the player opens (a profile, "Watch on YouTube",
 *   the provider's sign-in) goes to the in-app browser; anything else (an
 *   app's own scheme, `intent:`, `tel:`) is dropped.
 * - Inside the player's own frames (iOS asks about those too), `https` only:
 *   the player's page decides what it embeds, as it does in a browser.
 */
export function stayOnPlayer(
  request: WebViewNavigation,
  embed: VideoEmbed,
): boolean {
  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return false;
  }
  if (request.isTopFrame === false) {
    return target.protocol === "https:" || target.href === "about:blank";
  }
  if (target.href === "about:blank") return true;
  if (videoEmbedIsPlayerPage(embed, target.href)) return true;
  if (target.protocol === "https:") void openMessageLink(target.href);
  return false;
}

/**
 * The player WebView's fixed settings (#6410, #6430), one home for today's
 * card and the new look's: every request reaches `stayOnPlayer` (the
 * library hands one off the whitelist straight to the OS before asking the
 * app, so the whitelist is left open and `stayOnPlayer` is the one gate), no
 * windows, no file access, nothing kept between plays.
 */
export const PLAYER_WEBVIEW_SETTINGS = {
  originWhitelist: ["*"] as string[],
  allowsInlineMediaPlayback: true,
  allowsFullscreenVideo: true,
  mediaPlaybackRequiresUserAction: false,
  javaScriptCanOpenWindowsAutomatically: false,
  setSupportMultipleWindows: false,
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  incognito: true,
  bounces: false,
  scrollEnabled: false,
} as const;
