"use client";

import { useHanukkahCandles, useHolidayFlair } from "@repo/hooks";
import {
  HOLLY_SPRIG,
  SANTA_HAT,
  menorahGlyph,
  type FlairGlyph,
} from "@repo/chat-core/holiday-flair";
import { cn } from "@/lib/utils";

/**
 * The Holiday season's flair on web (#6149): a Santa hat on the nav crest and
 * on each message author's photo, and holly after their names, or during
 * Hanukkah a menorah lit to that night (#6521). The shapes are
 * `@repo/chat-core/holiday-flair`, which the phone draws too.
 *
 * `useHolidayFlairOn` is the one switch every site reads, and
 * `useHanukkahCandlesOn` picks menorah over holly. Specs stub both off
 * (`tests/setup.ts`), so a spec that renders a message or the nav needs no
 * chapter read for them.
 */
export function useHolidayFlairOn(): boolean {
  return useHolidayFlair();
}

/** The menorah's lit candles during Hanukkah, else null (the holly shows). */
export function useHanukkahCandlesOn(): number | null {
  return useHanukkahCandles();
}

function Glyph({
  glyph,
  className,
  testId,
}: {
  glyph: FlairGlyph;
  className?: string;
  testId: string;
}) {
  const { width, height } = glyph.viewBox;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("pointer-events-none shrink-0", className)}
    >
      {glyph.paths.map((p) => (
        <path key={p.d} d={p.d} fill={p.fill} />
      ))}
      {glyph.circles.map((c) => (
        <circle
          key={`${c.cx}-${c.cy}`}
          cx={c.cx}
          cy={c.cy}
          r={c.r}
          fill={c.fill}
        />
      ))}
    </svg>
  );
}

/** A Santa hat tipped onto the top right of whatever box holds it. */
export function SantaHat({ className }: { className?: string }) {
  return (
    <Glyph
      glyph={SANTA_HAT}
      testId="holiday-santa-hat"
      className={cn("absolute rotate-[18deg]", className)}
    />
  );
}

/**
 * What sits after an author's name, sized to a line of text: a holly sprig,
 * or during Hanukkah a menorah with that night's candles lit (#6521).
 */
export function NameFlair({
  candles,
  className,
}: {
  /** `useHanukkahCandlesOn()`: lit candles during Hanukkah, else null. */
  candles: number | null;
  className?: string;
}) {
  if (candles !== null) {
    return (
      <Glyph
        glyph={menorahGlyph(candles)}
        testId={`holiday-menorah-${candles}`}
        className={cn("h-4 w-[27px] self-center", className)}
      />
    );
  }
  return (
    <Glyph
      glyph={HOLLY_SPRIG}
      testId="holiday-holly"
      className={cn("h-3 w-[17px] self-center", className)}
    />
  );
}
