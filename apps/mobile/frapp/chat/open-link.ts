import { router } from "expo-router";
import {
  recordOfMentionHref,
  WEB_ADDRESS_PARAMS,
  webAddressRow,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webLinkTarget } from "@/lib/links/web-address-link";
import { asRoute } from "@/lib/href";
import {
  SHELL_PATHS,
  channelPath,
  eventPath,
  taskPath,
  threadPath,
} from "../shell/places";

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
 * The message a link names rides in the path, and the screen goes to it as
 * it opens (`message-jump.ts`, #6993).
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
  return channelPath(channelId, focusMessageId ?? undefined);
}

/**
 * Where an event's link leads in the new look (#7005): its own screen,
 * `/x/event?id=…`, for a mention of the event (`recordMentionToken`, a
 * chat card's Open event, a record pill) or a dashboard link to it
 * (`/events?event=…`, with `excuse=1` kept). `null` for anything else.
 */
export function eventLinkPath(href: string): string | null {
  const mention = recordOfMentionHref(href);
  if (mention) return mention.kind === "event" ? eventPath(mention.id) : null;
  const target = webLinkTarget(href);
  if (target?.pathname !== "/event-details") return null;
  // An editor, a day or the hours aren't on the new screen yet: those stay
  // on the dashboard page, as web keeps them on today's (`preview.js`).
  if (onlyTodaysPage(href)) return null;
  const { id, excuse } = target.params ?? {};
  return id ? eventPath(id, { excuse: excuse === "1" }) : null;
}

/**
 * Where a task's link leads in the new look (#7007): its own screen,
 * `/x/task?id=…`, for a mention of the task (`recordMentionToken`, a chat
 * card's Open task, a record pill, a Schedule row) or a dashboard link to
 * it (Activity's `?task=`, `?review=`, `?extension=`, and Calendar's
 * `/events?task=`). `null` for anything else.
 */
export function taskLinkPath(href: string): string | null {
  const mention = recordOfMentionHref(href);
  if (mention) return mention.kind === "task" ? taskPath(mention.id) : null;
  const target = webLinkTarget(href);
  if (target?.pathname !== "/activity") return null;
  const { task, review, extension } = target.params ?? {};
  const id = task ?? review ?? extension;
  return id ? taskPath(id) : null;
}

const TODAYS_EVENT_PARAMS = [
  WEB_ADDRESS_PARAMS.events.edit,
  WEB_ADDRESS_PARAMS.events.hours,
  WEB_ADDRESS_PARAMS.events.day,
];

function onlyTodaysPage(href: string): boolean {
  try {
    const { searchParams } = new URL(href, "https://frapp.invalid");
    return TODAYS_EVENT_PARAMS.some((key) => searchParams.has(key));
  } catch {
    return true;
  }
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
 * in the new look until their family is built. An event (#7005) and a
 * task (#7007) have: their links push their screens.
 */
export function openBodyLink(href: string): void {
  const page = eventLinkPath(href) ?? taskLinkPath(href);
  if (page) {
    router.push(asRoute(page));
    return;
  }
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
