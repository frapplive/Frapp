import { router } from "expo-router";
import { CHAT_LINK_MESSAGE_PARAM, webAddressRow } from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webLinkTarget } from "@/lib/links/web-address-link";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS, channelPath, threadPath } from "../shell/places";

/**
 * The dashboard pages a conversation's link is on (`web-addresses.ts`): a
 * channel's, and a direct conversation's.
 */
const CONVERSATION_PAGES: readonly string[] = ["/chat", "/messages"];

/**
 * Where a chat link leads in the new look (#6851): the conversation's own
 * screen, `/x/channel?channel=…&message=…`, a thread's (`/x/thread`, #6979)
 * for a link into one, or `null` for any link that isn't one to a
 * conversation. Read through the same table every link on the phone is
 * (`webLinkTarget`), so only this build's own dashboard links count.
 *
 * The message a link names rides in the path, but the screen doesn't jump
 * to it yet: it opens on the channel's newest messages until the jump is
 * built (step 4d).
 *
 * A link to a direct conversation (`/messages?channel=…`) opens the same
 * screen (step 4e, #6981), which draws a direct conversation as Messages
 * names it.
 */
export function channelLinkPath(href: string): string | null {
  const target = webLinkTarget(href);
  if (target?.pathname !== "/chat-thread") return null;
  // `webLinkTarget` answered, so the address parses.
  const page = webAddressRow(new URL(href.trim()).pathname)?.path;
  if (!page || !CONVERSATION_PAGES.includes(page)) return null;
  const { channelId, threadRootId, focusMessageId } = target.params ?? {};
  if (!channelId) return null;
  if (threadRootId) return threadPath(channelId, threadRootId);
  const path = channelPath(channelId);
  return focusMessageId
    ? `${path}&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(focusMessageId)}`
    : path;
}

/**
 * Opens a link tapped in a message's words. A chat link stays in the app,
 * as Slack and Discord open their message links in place: it replaces the
 * conversation already in front, so a link followed from a channel doesn't
 * stack a second one over it. A thread is pushed over whatever is in front,
 * as tapping its summary pushes it. Every other link leaves through
 * `openMessageLink`, which re-checks the address before the OS has it: a
 * web page opens in the in-app browser and a `mailto:` in the mail app. A
 * dashboard page is a web page here, since the other pages have no screen
 * in the new look until their family is built.
 */
export function openBodyLink(href: string): void {
  const path = channelLinkPath(href);
  if (!path) {
    void openMessageLink(href);
    return;
  }
  const toChannel = path.startsWith(`${SHELL_PATHS.channel}?`);
  if (toChannel && currentPathname() === SHELL_PATHS.channel) {
    router.replace(asRoute(path));
  } else {
    router.push(asRoute(path));
  }
}
