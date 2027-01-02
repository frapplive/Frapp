import { SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import {
  ONE_SHOT_ADDRESS_PARAMS,
  SPACE_LINK_PARAM,
  webAddressRow,
} from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { recordAt } from "./opens-as";

/**
 * The code's own words in the new tree's addresses: every route folder
 * under `app/(frapp)` (`move-screen.spec.ts` keeps this in step with the
 * folders) and the Settings pages' slugs. Only these may stay in a screen
 * name; any other segment is `[id]`, so a mistyped link to a name
 * (`/chat/some-channel`) can't carry it into a span.
 */
export const ROUTE_WORDS: ReadonlySet<string> = new Set([
  "appearance",
  "backwork",
  "bid",
  "channel-reports",
  "chapter",
  "chapters",
  "chat",
  "check-in",
  "confirm",
  "connect",
  "council-events",
  "council-review",
  "desktop-sign-in",
  "documents",
  "event-code",
  "events",
  "f",
  "found",
  "gallery",
  "join",
  "meetings",
  "members",
  "messages",
  "notes",
  "photos",
  "profile",
  "recruitment",
  "reports",
  "rush",
  "school",
  "service-review",
  "settings",
  "setup",
  "sign-in",
  "start-council",
  "suggestions",
  "team",
  "transcript",
  "upload",
  "welcome",
  "whats-new",
  "withdraw",
  ...SETTINGS_PAGES.map((page) => page.slug),
]);

/**
 * Whether `?new=` opens a form that stays for as long as the address has it
 * (`opens-as.ts`), and so isn't a mark the page takes off: closing it is going
 * back to the page under it.
 */
function opensForm(address: string): boolean {
  const without = addressWith(address, { [ONE_SHOT_ADDRESS_PARAMS.new]: null });
  return recordAt(address)?.key !== recordAt(without)?.key;
}

/**
 * The name a move's span carries for the page at an address (#7604): the
 * route's template and the parameters that open something on it, never a
 * value from the address. `/meetings/8c1e…?tab=notes` is
 * `meetings/[id]/tab`; `/chat?channel=…&thread=…` is `chat/channel/thread`;
 * a Settings page keeps its own name (`settings/members`), which is the
 * code's, never a member's.
 *
 * `of` is what the marker re-arms on: the address as it is, so another
 * channel in the same place is another move. `unmarked` is it without the
 * marks a page takes off once it has acted on them (`ONE_SHOT_ADDRESS_PARAMS`),
 * so that is none. One the name has stays: its screen is another without it.
 * Neither is ever sent.
 */
export function moveScreenFor(
  pathname: string,
  search: string,
): { screen: string; of: string; unmarked: string } {
  const params = new URLSearchParams(search);
  const page = webAddressRow(pathname);
  // Its row names every Settings page alike, so a page there is named by its
  // own words.
  const row = page?.path.startsWith("/settings/") ? null : page;
  const path = row ? row.path : templateOf(pathname);
  // A jump to a message, who asked to join, and the one-shot handshakes, move
  // nothing.
  const opens = (row?.params ?? []).filter(
    (key) =>
      key !== ONE_SHOT_ADDRESS_PARAMS.message &&
      key !== ONE_SHOT_ADDRESS_PARAMS.asks &&
      params.has(key),
  );
  const parts = [...segmentsOf(path), ...opens].filter(Boolean);
  const unmarked = new URLSearchParams(params);
  // The gate's own, before any page is drawn (`use-space-from-link.ts`).
  unmarked.delete(SPACE_LINK_PARAM);
  for (const mark of Object.values(ONE_SHOT_ADDRESS_PARAMS)) {
    const holds =
      opens.includes(mark) ||
      (mark === ONE_SHOT_ADDRESS_PARAMS.new &&
        opensForm(`${pathname}?${params.toString()}`));
    if (!holds) unmarked.delete(mark);
  }
  return {
    screen: parts.length ? parts.join("/") : "home",
    of: `${pathname}?${params.toString()}`,
    unmarked: `${pathname}?${unmarked.toString()}`,
  };
}

/** Segments, each a word of the code's or a `[param]`. */
function segmentsOf(path: string): string[] {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/^\[\.\.\.(\w+)\]$/, "[$1]"));
}

/**
 * A Settings page, or a path no page in the address table owns: the code's
 * route words stay (`ROUTE_WORDS`), anything else (an id, a code, a slug, a
 * name) is `[id]`.
 */
function templateOf(pathname: string): string {
  return pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => (ROUTE_WORDS.has(segment) ? segment : "[id]"))
    .join("/");
}
