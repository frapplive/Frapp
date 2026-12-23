import {
  RELEASE_NOTE_PLACES,
  freshReleaseNoteLines,
  releaseNoteGroups,
  type ReleaseNote,
  type ReleaseNotePlace,
} from "./release-note-rules";
import { RELEASE_NOTES } from "./release-notes";

/**
 * What's new draws each change as its own card, led by the glyph of the part
 * of the app it touches (#5571; Paul's critique of 2026-11-19: dated
 * paragraphs of bullets broke "show, don't write"). The area is read from the
 * line itself, so the notes, the line files and the fold bot keep their
 * plain-string format: **the first area a line names sets its card's glyph**.
 * The release-notes README lists the words, so a writer leads with the one
 * they mean.
 *
 * Each area is a key of the shared nav glyph set (`@repo/theme/nav-glyphs`),
 * so a card wears the silhouette the old sidebar and tab bar gave that
 * place. `@repo/validation` doesn't depend on the theme package; both apps
 * index `NAV_GLYPHS` with it, which the type checker holds to real keys.
 */
export type ReleaseNoteArea =
  | "activity"
  | "backwork"
  | "billing"
  | "chapter"
  | "chat"
  | "directory"
  | "documents"
  | "events"
  | "invite"
  | "meetings"
  | "photos"
  | "points"
  | "polls"
  | "recruitment"
  | "reports"
  | "roles"
  | "search"
  | "service"
  | "settings"
  | "study"
  | "tasks";

interface AreaRule {
  readonly area: ReleaseNoteArea;
  /** What the card's caption calls the area. */
  readonly label: string;
  /** The words that name it, matched case-blind on word edges. */
  readonly words: RegExp;
}

/**
 * Each area and the words that name it. Order only breaks a tie between two
 * matches that start at the same place; otherwise the earliest match wins.
 * Exported for the README's list and the spec.
 */
export const RELEASE_NOTE_AREAS: readonly AreaRule[] = Object.freeze([
  { area: "service", label: "Service hours", words: /\bservice hours?\b/i },
  { area: "study", label: "Study hours", words: /\bstudy\b/i },
  { area: "tasks", label: "Tasks", words: /\btasks?\b/i },
  {
    area: "meetings",
    label: "Meetings",
    words: /\b(meetings?|minutes|agendas?|recordings?|record a meeting)\b/i,
  },
  {
    area: "events",
    label: "Events",
    words: /\b(events?|calendar|check-in|check in|rsvps?|attendance)\b/i,
  },
  { area: "polls", label: "Polls", words: /\bpolls?\b/i },
  // Photos (#6263). Its own words only, never a bare "photo": chat's, a
  // task's and a profile's photos belong to those areas.
  { area: "photos", label: "Photos", words: /\b(albums?|photos page)\b/i },
  {
    area: "chat",
    label: "Chat",
    words:
      /\b(chat|channels?|messages?|threads?|repl(y|ies)|reactions?|mentions?|catch me up)\b/i,
  },
  {
    area: "documents",
    label: "Documents",
    words: /\b(documents?|files?|folders?|resources|uploads?|uploading)\b/i,
  },
  { area: "backwork", label: "Backwork", words: /\b(backwork|courses?)\b/i },
  {
    area: "recruitment",
    label: "Recruitment",
    words: /\b(rush|recruitment|recruiting|prospects?|bids?)\b/i,
  },
  {
    area: "points",
    label: "Points",
    words: /\b(points?(?! (you|to|at)\b)|leaderboard)\b/i,
  },
  {
    area: "billing",
    label: "Dues",
    words: /\b(dues|billing|payments?|subscription)\b/i,
  },
  { area: "roles", label: "Roles", words: /\broles?\b/i },
  { area: "reports", label: "Reports", words: /\breports?\b/i },
  {
    area: "directory",
    label: "Directory",
    words: /\b(directory|profiles?|alumni)\b/i,
  },
  {
    area: "activity",
    label: "Activity",
    words: /\b(activity|notifications?|push(es)?)\b/i,
  },
  { area: "invite", label: "Invites", words: /\binvit(e|es|ed|ing)\b/i },
  { area: "search", label: "Search", words: /\b(search|find)\b/i },
  {
    area: "settings",
    label: "Settings",
    words:
      /\b(settings|sign(ing|ed)? (in|out)|sign-in|password|account|accent|background)\b/i,
  },
]);

/** The card for a line that names no area: the chapter's own mark. */
const ANYWHERE = { area: "chapter", label: "Frapp" } as const;

export interface ReleaseNoteAreaInfo {
  readonly area: ReleaseNoteArea;
  readonly label: string;
}

/** The area a line's card leads with: the first one it names. */
export function releaseNoteArea(line: string): ReleaseNoteAreaInfo {
  let best: AreaRule | null = null;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const rule of RELEASE_NOTE_AREAS) {
    const index = line.search(rule.words);
    if (index >= 0 && index < bestIndex) {
      best = rule;
      bestIndex = index;
    }
  }
  return best ? { area: best.area, label: best.label } : ANYWHERE;
}

/**
 * The line over a change in the new Frapp's What's new, the same on web and
 * the phone: the part of the app it touched, then where it is ("Chat, Web").
 */
export function releaseNoteChangeMeta(
  line: string,
  place: ReleaseNotePlace,
): string {
  const { label } = releaseNoteArea(line);
  const placeLabel = RELEASE_NOTE_PLACES.find((p) => p.place === place)?.label;
  return placeLabel ? `${label}, ${placeLabel}` : label;
}

/** One change, as a card draws it. */
export interface ReleaseNoteChange {
  readonly date: string;
  readonly place: ReleaseNotePlace;
  readonly line: string;
}

/**
 * How many cards the dialog and sheet that open by themselves after an
 * update show before "See all updates". The What's new page and screen are
 * the one full surface (#5571: "the page, or a one-time dialog that links to
 * it, not both with full content"); the dialog is a glance at the newest.
 */
export const WHATS_NEW_PREVIEW_LIMIT = 3;

/**
 * The changes the dialog and sheet lead with, and how many more the full page
 * holds. `here` is the app asking. The order is the member's news first:
 *
 * 1. lines this update brought, where an entry grew
 *    ({@link freshReleaseNoteLines}), so a day that gained a line leads with
 *    it;
 * 2. then changes for both apps and for `here`, before the other app's, so a
 *    phone's glance isn't spent on web-only changes;
 * 3. then newest entry first, each in its place order.
 *
 * It ranks and never filters: "fresh" is new since this device last loaded,
 * which can run ahead of what it last showed (a load where the dialog stood
 * down), so a line set apart as old may never have been seen here. Every
 * line stays reachable, at worst behind See all updates.
 */
export function whatsNewPreview(
  notes: readonly ReleaseNote[],
  here: Exclude<ReleaseNotePlace, "everywhere">,
  fresh: readonly string[] = [],
  limit = WHATS_NEW_PREVIEW_LIMIT,
): { changes: ReleaseNoteChange[]; more: number } {
  const placeRank = (place: ReleaseNotePlace) =>
    place === "everywhere" || place === here ? 0 : 1;
  const ranked = notes
    .flatMap((note) => {
      const marked = freshReleaseNoteLines(note, fresh);
      return releaseNoteGroups(note).flatMap((group) =>
        group.lines.map((line) => ({
          change: { date: note.date, place: group.place, line },
          rank: (marked.has(line) ? 0 : 2) + placeRank(group.place),
        })),
      );
    })
    // Stable: equal ranks keep newest-first, place order.
    .sort((a, b) => a.rank - b.rank)
    .map(({ change }) => change);
  return {
    changes: ranked.slice(0, limit),
    more: Math.max(0, ranked.length - limit),
  };
}

/**
 * Changes grouped under their entry's date, newest date first, for the
 * dialog and sheet to label each run of cards with its day, as the page does.
 */
export function releaseNoteChangesByDate(
  changes: readonly ReleaseNoteChange[],
): { date: string; changes: ReleaseNoteChange[] }[] {
  const byDate = new Map<string, ReleaseNoteChange[]>();
  for (const change of changes) {
    byDate.set(change.date, [...(byDate.get(change.date) ?? []), change]);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => ({ date, changes: list }));
}

/**
 * Every change in the notes, newest entry first and each entry in its place
 * order: the list the What's new page and screen draw in full (3H, #7693).
 */
export function allReleaseNoteChanges(
  notes: readonly ReleaseNote[] = RELEASE_NOTES,
): ReleaseNoteChange[] {
  return notes.flatMap((note) =>
    releaseNoteGroups(note).flatMap((group) =>
      group.lines.map((line) => ({ date: note.date, place: group.place, line })),
    ),
  );
}

/**
 * What's new's search, the same on web and the phone: a change matches when
 * every word typed is in its line or in the words over it (its area and
 * where it is, `releaseNoteChangeMeta`), any case, in any order. So "chat
 * web" finds a web-only chat change. An empty search keeps every change.
 */
export function searchReleaseNoteChanges(
  changes: readonly ReleaseNoteChange[],
  query: string,
): ReleaseNoteChange[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...changes];
  return changes.filter((change) => {
    const haystack =
      `${change.line} ${releaseNoteChangeMeta(change.line, change.place)}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/**
 * Every line, across the notes, that this device's latest update brought
 * (`freshReleaseNoteLines` per entry): the lines What's new sets in
 * semibold, the same on web and the phone.
 */
export function freshReleaseLinesIn(
  notes: readonly ReleaseNote[],
  fresh: readonly string[],
): Set<string> {
  const lines = new Set<string>();
  for (const note of notes) {
    for (const line of freshReleaseNoteLines(note, fresh)) lines.add(line);
  }
  return lines;
}
