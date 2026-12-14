import {
  HOLLY_SPRIG,
  SANTA_HAT,
  menorahGlyph,
  type FlairGlyph,
} from "@repo/chat-core/holiday-flair";
import { cn } from "../ui/cn";

/**
 * The Holiday season's flair in the new chat (#6149, #6521; kept in the
 * new look by Paul's 2026-12-03 ruling on #6450, #6919): a Santa hat on the
 * face that starts a run, and after the name a holly sprig, or during
 * Hanukkah a menorah lit to that night. The shapes and their paints are the
 * season's own (`@repo/chat-core/holiday-flair`), the ones today's chat and
 * the phone's new chat draw (`apps/mobile/frapp/chat/flair.tsx`); this file
 * only sizes them from the new tree's tokens.
 *
 * It sits beside the words, never behind them, and a screen reader skips
 * it: it says nothing a member needs.
 */
export type Flair = {
  /** The season is on for this chapter today (`useHolidayFlair`). */
  on: boolean;
  /** Lit candles during Hanukkah, else null: holly (`useHanukkahCandles`). */
  candles: number | null;
};

function Glyph({
  glyph,
  className,
  testId,
}: {
  glyph: FlairGlyph;
  className: string;
  testId: string;
}) {
  const { width, height } = glyph.viewBox;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
      viewBox={`0 0 ${width} ${height}`}
      // Its own shape's proportions, so one side from a token sets both.
      style={{ aspectRatio: `${width} / ${height}` }}
      className={cn("fr:pointer-events-none fr:shrink-0", className)}
    >
      {glyph.paths.map((path) => (
        <path key={path.d} d={path.d} fill={path.fill} />
      ))}
      {glyph.circles.map((circle) => (
        <circle
          key={`${circle.cx}-${circle.cy}`}
          cx={circle.cx}
          cy={circle.cy}
          r={circle.r}
          fill={circle.fill}
        />
      ))}
    </svg>
  );
}

/**
 * The hat, tipped onto the top right of the face it sits over: its parent
 * is a positioned box around the face, which clips nothing (the face itself
 * clips its picture).
 */
export function FaceHat() {
  return (
    <Glyph
      glyph={SANTA_HAT}
      testId="flair-hat"
      className="fr:absolute fr:-top-2 fr:-right-1.5 fr:h-auto fr:w-icon fr:rotate-12"
    />
  );
}

/** What follows a sender's name: holly, or that night's menorah. */
export function NameFlair({ candles }: { candles: number | null }) {
  return candles === null ? (
    <Glyph
      glyph={HOLLY_SPRIG}
      testId="flair-holly"
      className="fr:h-icon-small fr:w-auto fr:self-center"
    />
  ) : (
    <Glyph
      glyph={menorahGlyph(candles)}
      testId={`flair-menorah-${candles}`}
      className="fr:h-icon-small fr:w-auto fr:self-center"
    />
  );
}
