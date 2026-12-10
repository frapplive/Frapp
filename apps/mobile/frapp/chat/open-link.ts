import { router } from "expo-router";
import {
  DOCUMENT_LINK_PARAM,
  DOCUMENT_LINK_PATH,
  EVENT_LINK_PARAM,
  EVENT_LINK_PATH,
  TASK_MENTION_PATH,
  WEB_ADDRESS_PARAMS,
  frappPathForLink,
  recordOfMentionHref,
  type RecordMentionTarget,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS } from "../shell/places";

/**
 * Where a link tapped in the new look leads (#7609): one read of the shared
 * address table (`frappAddressFor` in `@repo/validation`'s
 * `web-addresses.ts`), so a kind of record opens its screen because its row
 * says so, not because a chain here names it.
 *
 * A mention (`recordMentionToken`: a pill, a chat card's Open, a Schedule
 * row) is read on production's origin and this build's own, and opens the
 * record's address on this build. Any other link counts only on this build's
 * own dashboard origin (`webAppOrigin`): on a staging build a production link
 * names records the staging API doesn't have.
 */
export function frappLinkPath(href: string): string | null {
  const own = webAppOrigin();
  const mention = recordOfMentionHref(href, [own]);
  return frappPathForLink(mention ? addressOf(mention, own) : href, [own]);
}

/** A mentioned record's dashboard address on `origin`. */
function addressOf({ kind, id }: RecordMentionTarget, origin: string): string {
  const [path, param] =
    kind === "event"
      ? [EVENT_LINK_PATH, EVENT_LINK_PARAM]
      : kind === "task"
        ? [TASK_MENTION_PATH, WEB_ADDRESS_PARAMS.activity.task]
        : [DOCUMENT_LINK_PATH, DOCUMENT_LINK_PARAM];
  return `${origin}${path}?${param}=${encodeURIComponent(id)}`;
}

/** `frappLinkPath`, when it leads to `pathname`. */
function linkPathTo(href: string, pathname: string): string | null {
  const path = frappLinkPath(href);
  return path?.startsWith(`${pathname}?`) ? path : null;
}

/**
 * Where a chat link leads in the new look (#6851): the conversation's own
 * screen, `/x/channel?channel=…&message=…`, a thread's (`/x/thread`, #6979)
 * for a link into one, or `null` for any link that isn't one to a
 * conversation, a channel's or a direct one's (step 4e, #6981). The message
 * a link names rides in the path, and the screen goes to it as it opens
 * (`message-jump.ts`, #6993).
 */
export function channelLinkPath(href: string): string | null {
  return (
    linkPathTo(href, SHELL_PATHS.thread) ??
    linkPathTo(href, SHELL_PATHS.channel)
  );
}

/**
 * Where an event's link leads in the new look (#7005): its own screen,
 * `/x/event?id=…`, for a mention of the event or a dashboard link to it
 * (`/events?event=…`, with `excuse=1` kept). An editor, a day or the hours
 * aren't on the new screen yet: those stay on the dashboard page.
 */
export function eventLinkPath(href: string): string | null {
  return linkPathTo(href, SHELL_PATHS.event);
}

/**
 * Where a task's link leads in the new look (#7007): its own screen,
 * `/x/task?id=…`, for a mention of the task or a dashboard link to it
 * (Activity's `?task=`, `?review=`, `?extension=`, and Calendar's
 * `/events?task=`).
 */
export function taskLinkPath(href: string): string | null {
  return linkPathTo(href, SHELL_PATHS.task);
}

/**
 * Opens a link tapped in a message's words, or a card's or pill's record.
 * A Frapp link with a screen in the app stays in the app (#7609), as Slack
 * and Discord open their own links in place: a document, a folder, minutes,
 * a member, an event, a task or an album is pushed over the chat, so Back
 * returns to it. A conversation's link replaces the conversation already in
 * front, so a link followed from a channel doesn't stack a second one over
 * it; a thread is pushed over whatever is in front, as tapping its summary
 * pushes it. Every other link leaves through `openMessageLink`, which
 * re-checks the address before the OS has it: a web page opens in the in-app
 * browser and a `mailto:` in the mail app.
 */
export function openBodyLink(href: string): void {
  const path = frappLinkPath(href);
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
