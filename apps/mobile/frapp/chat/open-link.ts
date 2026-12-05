import { router } from "expo-router";
import { CHAT_LINK_MESSAGE_PARAM, webAddressRow } from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webLinkTarget } from "@/lib/links/web-address-link";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS, channelPath } from "../shell/places";

/** The dashboard page a channel's link is on (`web-addresses.ts`). */
const CHAT_PAGE = "/chat";

/**
 * Where a chat link leads in the new look (#6851): the channel's own screen,
 * `/x/channel?channel=…&message=…`, or `null` for any link that isn't one
 * to a channel. Read through the same table every link on the phone is
 * (`webLinkTarget`), so only this build's own dashboard links count.
 *
 * The message a link names rides in the path, but the screen doesn't jump
 * to it yet: it opens on the channel's newest messages until the jump is
 * built (step 4d). A link into a thread carries the message the thread
 * hangs from, until threads have their own pushed screen (step 4c).
 *
 * A link to a direct conversation (`/messages?channel=…`) is not one: the
 * table sends it to the same screen of today's app, but the channel screen
 * is a channel's, and direct conversations arrive with the Messages tab
 * (step 4e). It opens as any other link does.
 */
export function channelLinkPath(href: string): string | null {
  const target = webLinkTarget(href);
  if (target?.pathname !== "/chat-thread") return null;
  // `webLinkTarget` answered, so the address parses.
  if (webAddressRow(new URL(href.trim()).pathname)?.path !== CHAT_PAGE) {
    return null;
  }
  const { channelId, threadRootId, focusMessageId } = target.params ?? {};
  if (!channelId) return null;
  const messageId = threadRootId ?? focusMessageId;
  const path = channelPath(channelId);
  return messageId
    ? `${path}&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(messageId)}`
    : path;
}

/**
 * Opens a link tapped in a message's words. A chat link stays in the app,
 * as Slack and Discord open their message links in place: it replaces the
 * conversation already in front, so a link followed from a channel doesn't
 * stack a second one over it. Every other link leaves through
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
  if (currentPathname() === SHELL_PATHS.channel) {
    router.replace(asRoute(path));
  } else {
    router.push(asRoute(path));
  }
}
