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
 * The same tile, padding and radius as web's card, drawn with the site's own
 * classes (`.note-card` in `app/site.css`). No fresh mark: "new since your last visit" is per device in the apps, and this page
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
    <li className="note-card">
      <span aria-hidden="true" className="tile">
        <svg viewBox={GLYPH_VIEW_BOX} width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
          <path d={paths.back} opacity={GLYPH_BACK_OPACITY.rest} />
          <path d={paths.front} />
        </svg>
      </span>
      <div>
        <p className="note-area">{label}</p>
        <p className="note-line">{line}</p>
      </div>
    </li>
  );
}
