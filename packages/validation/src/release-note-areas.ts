import {
  freshReleaseNoteLines,
  releaseNoteGroups,
  type ReleaseNote,
  type ReleaseNotePlace,
} from "./release-notes";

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
 * so a card wears the silhouette the sidebar and the phone's tab bar give that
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
  { area: "points", label: "Points", words: /\b(points?|leaderboard)\b/i },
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
 * The changes the dialog and sheet lead with, newest first in each entry's
 * place order, and how many more the full page holds. Where an entry sets
 * lines apart as new with this update ({@link freshReleaseNoteLines}), only
 * those count: the rest were shown before.
 */
export function whatsNewPreview(
  notes: readonly ReleaseNote[],
  fresh: readonly string[] = [],
  limit = WHATS_NEW_PREVIEW_LIMIT,
): { changes: ReleaseNoteChange[]; more: number } {
  const all = notes.flatMap((note) => {
    const marked = freshReleaseNoteLines(note, fresh);
    return releaseNoteGroups(note).flatMap((group) =>
      group.lines
        .filter((line) => marked.size === 0 || marked.has(line))
        .map((line) => ({ date: note.date, place: group.place, line })),
    );
  });
  return { changes: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
