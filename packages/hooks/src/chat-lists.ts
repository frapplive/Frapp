import { formatDay } from "@repo/formatting";
import { LINKS_PANE_WORDS } from "@repo/validation";
import type { ChannelLink } from "./activity-rows";

/**
 * A channel's Links, as both apps draw them (#7871), from its details. What
 * each row says is here once; each app draws the rows its own way.
 */

export interface LinkListRow {
  key: string;
  id: string;
  url: string;
  title: string;
  meta: string;
  /** Marked done, or hidden, by the member: greyed, its check on. */
  done: boolean;
}

/**
 * A channel's Links (#5779, #5809): the form's title (or its site), who
 * posted it and when, and Done once the member marked it.
 */
export function linkListRows(links: readonly ChannelLink[]): LinkListRow[] {
  return links.map((link) => {
    const done = link.state !== null;
    return {
      key: link.id,
      id: link.id,
      url: link.url,
      title: link.title ?? link.host,
      meta: [
        link.posted_by_name,
        formatDay(link.posted_at),
        done ? LINKS_PANE_WORDS.done : null,
      ]
        .filter(Boolean)
        .join(" · "),
      done,
    };
  });
}
