import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import {
  RELEASE_NOTE_PLACES,
  releaseNoteArea,
  type ReleaseNotePlace,
} from "@repo/validation";
import { NavGlyph } from "@/components/layout/nav-glyphs";
import { cn } from "@/lib/utils";

/**
 * One What's new change as its own card (#5571): the glyph of the part of the
 * app it touches in a tile, the area's name, and the line. The area is the
 * first one the line names (`releaseNoteArea` in `@repo/validation`), and the
 * glyph is that place's silhouette from the shared nav set, so a Tasks change
 * wears the sidebar's Tasks shape. The phone draws the same card
 * (`apps/mobile/components/whats-new/release-note-change-card.tsx`), and so
 * does the landing's public changelog
 * (`apps/landing/components/changelog/release-note-change-card.tsx`): a
 * change to the card's shape changes all three.
 *
 * `fresh` sets the line in semibold with a "New:" for screen readers, the
 * mark an entry gives the lines its latest deploy brought. `showPlace` adds
 * "Web" or "Mobile" after the area, for the dialog, which lists changes
 * without the entry's subheadings.
 */
export function ReleaseNoteChangeCard({
  line,
  place,
  fresh = false,
  showPlace = false,
}: {
  line: string;
  place: ReleaseNotePlace;
  fresh?: boolean;
  showPlace?: boolean;
}) {
  const { area, label } = releaseNoteArea(line);
  const placeLabel = showPlace
    ? RELEASE_NOTE_PLACES.find((p) => p.place === place)?.label
    : null;
  return (
    <li
      className={cn(
        "flex items-start gap-3 rounded-lg border border-border bg-card p-3 text-sm text-foreground",
        fresh && "font-semibold",
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-popover text-muted-foreground"
      >
        <NavGlyph paths={NAV_GLYPHS[area]} className="size-5" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-caption font-normal text-muted">
          {placeLabel ? `${label} · ${placeLabel}` : label}
        </p>
        <p>
          {fresh ? <span className="sr-only">New: </span> : null}
          {line}
        </p>
      </div>
    </li>
  );
}
