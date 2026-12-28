import { SANTA_HAT, type FlairGlyph } from "@repo/chat-core/holiday-flair";
import { webLook } from "../look/web";
import type { FlairLook } from "./flair.look";
import { boxOf, HAT_TILT, markOf, type NameFlairProps } from "./flair.model";

const uiClass = webLook<FlairLook>("flair");
const HAT_CLASS = "fr:pointer-events-none fr:-top-2 fr:-right-1.5 fr:h-auto";
const MARK_CLASS = "fr:pointer-events-none fr:w-auto";

/**
 * The Holiday season's flair: it sits beside the words, never behind them, and
 * a screen reader skips it, since it says nothing anyone needs.
 */
function Drawn({
  glyph,
  className,
  tilt = 0,
}: {
  glyph: FlairGlyph;
  className: string;
  tilt?: number;
}) {
  const { viewBox, aspect } = boxOf(glyph);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={viewBox}
      style={{
        aspectRatio: aspect,
        rotate: tilt ? `${tilt}deg` : undefined,
      }}
      className={className}
    >
      {glyph.paths.map((path) => (
        <path key={path.d} {...path} />
      ))}
      {glyph.circles.map((circle) => (
        <circle key={`${circle.cx}-${circle.cy}`} {...circle} />
      ))}
    </svg>
  );
}

/** The hat, tipped onto the top right of the face it is laid over. */
export function FaceHat() {
  return (
    <Drawn
      glyph={SANTA_HAT}
      tilt={HAT_TILT}
      className={uiClass("hat", {}, HAT_CLASS)}
    />
  );
}

/** What follows a sender's name: holly, or that night's menorah. */
export function NameFlair(props: NameFlairProps) {
  return (
    <Drawn glyph={markOf(props)} className={uiClass("mark", {}, MARK_CLASS)} />
  );
}
