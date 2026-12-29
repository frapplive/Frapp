import { router } from "expo-router";
import {
  frappPathForLink,
  recordMentionAddress,
  recordOfMentionHref,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { currentPathname } from "@/lib/current-pathname";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS, isTabPath } from "../shell/places";
import { ONE_PRESS } from "../shell/use-shell-nav";

/**
 * Where a link tapped in the new look leads (#7609): one read of the shared
 * address table (`frappAddressFor` in `@repo/validation`'s
 * `web-addresses.ts`), so a kind of record opens its screen because its row
 * says so, not because a chain here names it.
 *
 * A mention (`recordMentionToken`: a pill, a chat card's Open, a Schedule
 * row) is read on production's origin and this build's own, and opens the
 * record's address on this build. Any other link counts only on this build's
 * own dashboard origin (`webAppOrigin`): a build pointed at another
 * server doesn't have the records a production link names.
 */
export function frappLinkPath(href: string): string | null {
  const own = webAppOrigin();
  const mention = recordOfMentionHref(href, [own]);
  return frappPathForLink(
    mention ? recordMentionAddress(mention.kind, mention.id, own) : href,
    [own],
  );
}

/**
 * Opens a link tapped in a message's words, or a card's or pill's record.
 * A Frapp link with a screen in the app stays in the app (#7609), as Slack
 * and Discord open their own links in place: a document, a folder, minutes,
 * a member, an event, a task or an album is pushed over the chat, so Back
 * returns to it; your Profile is a tab, gone down to. A conversation's link replaces the conversation already in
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
  openLinkedPath(path);
}

/** The last screen pushed from here, and when. */
let last = { path: "", at: -Infinity };

/**
 * Opens one of the app's own screens from a link or a card, as above. A
 * second press on the same one that lands before the new screen covers the
 * first (a double tap) would stack a second copy, so it does nothing.
 */
export function openLinkedPath(path: string): void {
  // A tab (your Profile, 3D7 #7439) is gone down to, never pushed: a second
  // copy of the tabs over the chat would stack.
  if (isTabPath(path)) {
    router.dismissTo(asRoute(path));
    return;
  }
  const toChannel = path.startsWith(`${SHELL_PATHS.channel}?`);
  if (toChannel && currentPathname() === SHELL_PATHS.channel) {
    router.replace(asRoute(path));
    return;
  }
  const now = Date.now();
  if (path === last.path && now - last.at < ONE_PRESS) return;
  last = { path, at: now };
  router.push(asRoute(path));
}
