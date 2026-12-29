import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import {
  threadTarget,
  type NotificationTarget,
} from "@/lib/notifications/targets";

/**
 * Where an Ask source opens on the phone (`spec/behavior/ai.md` § Frapp Intelligence; #451),
 * or `null` when this build has no screen for it. Which sources open at all
 * is `askSourceOpenTarget` in `@repo/validation`, shared with web; this is
 * only the phone's screens for them. A source with no screen is still
 * listed, as plain text: kinds and targets are open strings on the wire
 * (`ask.ts`), so a newer server can cite something this build can't open.
 *
 * - A document opens in the in-app browser from where the member is
 *   (`useAskSourceOpener` fetches its signed link), so it is
 *   `{ document }`, not a route.
 * - A backwork file (#5209) is fetched the same way and downloads: the phone
 *   has no Backwork screen yet (#357), and the member wanted the file.
 * - Minutes open the minutes screen.
 * - A channel message opens its channel at the message, and a reply its
 *   thread at the reply.
 * - Live data opens the screen it was read from: the asker's own points on
 *   Points, the chapter's standings in the Directory sorted by points
 *   (#5950). Dues has no screen (its front end was taken out, Paul
 *   2026-12-14, #7928), so a dues source has no link.
 *
 * The routes are spelled `pathname: "…"` so `lib/routes.spec.ts` checks them
 * against the file tree (see `lib/notifications/targets.ts`).
 */
export type AskSourceOpening =
  | { kind: "document"; documentId: string }
  | { kind: "backwork"; backworkId: string }
  | { kind: "route"; target: NotificationTarget };

// Every page Ask can cite is named here, so a page added to
// `ASK_SOURCE_PAGES` fails to compile until it is given a screen or `null`
// (no screen: the chip is plain text).
const PAGES: Record<AskSourcePage, NotificationTarget | null> = {
  members: { pathname: "/directory" },
  events: { pathname: "/events" },
  points: { pathname: "/points" },
  standings: { pathname: "/directory", params: { sort: "points" } },
  dues: null,
  // The Tasks screen folded into Activity (#5948).
  tasks: { pathname: "/activity" },
};

export function askSourceOpening(source: AskSource): AskSourceOpening | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "document":
      return { kind: "document", documentId: target.document_id };
    case "meeting":
      return {
        kind: "route",
        target: {
          pathname: "/minutes-details",
          params: { id: target.meeting_id },
        },
      };
    case "message":
      return {
        kind: "route",
        target: target.thread_root_id
          ? threadTarget(
              target.channel_id,
              target.thread_root_id,
              target.message_id,
            )
          : {
              pathname: "/chat-thread",
              params: {
                channelId: target.channel_id,
                focusMessageId: target.message_id,
              },
            },
      };
    case "page": {
      const route = PAGES[target.page];
      return route ? { kind: "route", target: route } : null;
    }
    case "backwork":
      return { kind: "backwork", backworkId: target.backwork_id };
  }
}
