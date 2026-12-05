import { router } from "expo-router";
import { CHAT_LINK_MESSAGE_PARAM } from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webLinkTarget } from "@/lib/links/web-address-link";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS, channelPath } from "../shell/places";

/**
 * Where a chat link leads in the new look (#6851): the channel's own screen,
 * `/x/channel?channel=…&message=…`, or `null` for any link that isn't one
 * to a conversation. Read through the same table every link on the phone is
 * (`webLinkTarget`), so only this build's own dashboard links count.
 *
 * A link into a thread opens its channel on the message the thread hangs
 * from, until threads have their own pushed screen (step 4c).
 */
export function channelLinkPath(href: string): string | null {
  const target = webLinkTarget(href);
  if (target?.pathname !== "/chat-thread") return null;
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
 * stack a second one over it. Every other link opens in the in-app browser
 * (`openMessageLink`, which re-checks the address before the OS has it): the
 * other dashboard pages have no screen in the new look until their family
 * is built.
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
