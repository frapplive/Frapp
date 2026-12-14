import { WEB_ADDRESS_PARAMS, webAddressRow } from "@repo/validation";

/**
 * The name a move's span carries for the page at an address (#7604): the
 * route's template and the parameters that open something on it, never a
 * value from the address. `/meetings/8c1e…?tab=notes` is
 * `meetings/[id]/tab`; `/chat?channel=…&thread=…` is `chat/channel/thread`;
 * a Settings page keeps its own name (`settings/members`), which is the
 * code's, never a member's.
 *
 * `of` is what the marker re-arms on: the address as it is, so another
 * channel in the same place is another move. It is never sent.
 */
export function moveScreenFor(
  pathname: string,
  search: string,
): { screen: string; of: string } {
  const params = new URLSearchParams(search);
  const row = webAddressRow(pathname);
  const path = row ? row.path : templateOf(pathname);
  // A jump to a message, and the one-shot handshakes, move nothing.
  const opens = (row?.params ?? []).filter(
    (key) => key !== WEB_ADDRESS_PARAMS.chat.message && params.has(key),
  );
  const parts = [...segmentsOf(path), ...opens].filter(Boolean);
  return {
    screen: parts.length ? parts.join("/") : "home",
    of: `${pathname}?${params.toString()}`,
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
 * A path no page in the address table owns: words of letters stay, anything
 * else (an id, a code) is `[id]`. A public form's slug (`/f/<slug>`) is a
 * chapter's own word, so it never stays.
 */
function templateOf(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  return segments
    .map((segment, index) =>
      /^[a-z][a-z-]*$/.test(segment) && !(index > 0 && segments[index - 1] === "f")
        ? segment
        : "[id]",
    )
    .join("/");
}
