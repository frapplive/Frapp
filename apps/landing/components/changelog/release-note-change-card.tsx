import {
  GLYPH_BACK_OPACITY,
  GLYPH_VIEW_BOX,
  NAV_GLYPHS,
} from "@repo/theme/nav-glyphs";
import { releaseNoteArea } from "@repo/validation";

/*
 * One changelog line as its own card (#6278), the card the apps' What's new
 * draws (#5571): the glyph of the part of the app the line touches in a tile,
 * the area's name, then the line. The area is the first one the line names
 * (`releaseNoteArea` in `@repo/validation`) and the glyph is that place's
 * silhouette from the shared nav set (`@repo/theme/nav-glyphs`), the same pair
 * `apps/web/components/whats-new/release-note-change-card.tsx` and the phone's
 * read, so a line wears one shape on all three surfaces.
 *
 * The same tile, padding and radius as web's card; only the type differs: the
 * landing's own roles (`text-caption`, `text-body`, the locked six a storefront
 * page uses) rather than the dashboard's `text-sm`. No fresh
 * mark: "new since your last visit" is per device in the apps, and this page
 * has no device to remember.
 *
 * The glyph is drawn here rather than imported from web's `NavGlyph`: there is
 * no shared web-component package, and the drawing is the two paths of the
 * shared set at the shared rest opacity, so the shape itself has one home.
 */
export function ReleaseNoteChangeCard({ line }: { line: string }) {
  const { area, label } = releaseNoteArea(line);
  const paths = NAV_GLYPHS[area];
  return (
    <li className="flex items-start gap-3 rounded-lg border border-border bg-card p-3">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-popover text-muted-foreground"
      >
        <svg
          viewBox={GLYPH_VIEW_BOX}
          className="size-5"
          fill="currentColor"
          aria-hidden="true"
          focusable="false"
        >
          <path d={paths.back} opacity={GLYPH_BACK_OPACITY.rest} />
          <path d={paths.front} />
        </svg>
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-caption text-muted">{label}</p>
        <p className="text-body text-foreground">{line}</p>
      </div>
    </li>
  );
}
