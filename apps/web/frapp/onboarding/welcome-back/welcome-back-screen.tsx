"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  houseBuildDuration,
  layoutHouse,
  type HouseInput,
  type HouseState,
} from "@repo/hooks/house-layout";
import type { CatchUpRow, WelcomeBackChip } from "@repo/hooks/welcome-back";
import { house, motion } from "@repo/theme/tokens";
import { JOIN_WORDS, WELCOME_BACK_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { usePrefersReducedMotion } from "../../ui/reduced-motion";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";

/**
 * The house's two beats on Welcome back: the rooms light one by one, then
 * your room lights last with its ring (`arriving`), or, back after a long
 * time, the faces who joined since are ringed (`newFaces`). Reduce Motion
 * shows the last beat still. The phone's `useWelcomeBackHouse` likewise.
 */
export function useWelcomeBackHouse(
  input: HouseInput | null,
  longAway: boolean,
): HouseState {
  const reduced = usePrefersReducedMotion();
  const last: HouseState = longAway ? "newFaces" : "arriving";
  // The house whose rooms have all lit; a new house lights again.
  const [lit, setLit] = useState<HouseInput | null>(null);
  const span = useMemo(
    () =>
      input
        ? motion.context.duration +
          houseBuildDuration(layoutHouse(input, house), house)
        : 0,
    [input],
  );
  useEffect(() => {
    if (!input || reduced) return;
    const timer = window.setTimeout(() => setLit(input), span);
    return () => window.clearTimeout(timer);
  }, [input, reduced, span]);
  return reduced || (input !== null && lit === input) ? last : "building";
}

/**
 * Welcome back, on the web (Cutover 4.6, #6564; `M-Phone` 3, `N-PhoneStates`
 * "Back after 41 days"): the phone's `welcome-back-screen.tsx` at desktop
 * size, in joining's frame. The chapter's eyebrow, "Welcome back, Jordan.",
 * the house in the chapter's colour with your room lighting last, then what
 * came with you as chips (`welcomeBackChips`) and Continue. The web asks no
 * notifications question, as its join welcome never has.
 *
 * Away 30 days or more (`isLongAway`), it says how long and how many new
 * faces, the house rings them, and one card counts what was missed
 * (`catchUpRows`): Catch me up opens Announcements, Go to Messages skips.
 * It is never a front door: that shows once per person.
 */
export function WelcomeBackScreen({
  chapter,
  name,
  houseInput,
  chips,
  away,
  rows,
  accent,
  pending = false,
  onContinue,
  onCatchUp,
  onSkip,
}: {
  chapter: {
    name: string;
    university: string | null;
    branding?: Record<string, unknown> | null;
  };
  name: string | null;
  houseInput: HouseInput | null;
  chips: readonly WelcomeBackChip[];
  away: { days: number; newFaces: number } | null;
  rows: readonly CatchUpRow[];
  /** The chapter's palette (`chapterAccentVars`). */
  accent?: CSSProperties;
  pending?: boolean;
  onContinue: () => void;
  onCatchUp: () => void;
  onSkip: () => void;
}) {
  const state = useWelcomeBackHouse(houseInput, away !== null);
  const title = WELCOME_BACK_WORDS.title(name);
  return (
    <JoinFrame
      label={title}
      accent={accent}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(chapter.name, chapter.university)}
          title={title}
          line={
            away
              ? WELCOME_BACK_WORDS.awayLine(away.days, away.newFaces)
              : null
          }
        />
      }
      house={(width) => (
        <House
          input={houseInput}
          state={houseInput ? state : "blueprint"}
          chapter={chapter}
          width={width}
        />
      )}
      panel={
        away ? (
          <>
            {rows.length > 0 ? (
              <ul
                aria-label={WELCOME_BACK_WORDS.missedLabel}
                className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-3 fr:py-1"
              >
                {rows.map((row) => (
                  <MissedRow key={row.kind} row={row} />
                ))}
              </ul>
            ) : null}
            <Button variant="main" pending={pending} onClick={onCatchUp}>
              {WELCOME_BACK_WORDS.catchUp}
            </Button>
            <Button pending={pending} onClick={onSkip}>
              {WELCOME_BACK_WORDS.skip}
            </Button>
          </>
        ) : (
          <>
            {chips.length > 0 ? (
              <ul
                aria-label={WELCOME_BACK_WORDS.cameWithYou}
                className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:justify-center fr:gap-2 fr:p-0"
              >
                {chips.map((chip) => (
                  <li
                    key={chip}
                    data-chip={chip}
                    className="fr:rounded-tile fr:border fr:border-line fr:bg-raised fr:px-3 fr:py-1.5 fr:text-meta fr:font-semibold fr:text-text-muted"
                  >
                    {WELCOME_BACK_WORDS.chip[chip]}
                  </li>
                ))}
              </ul>
            ) : null}
            <Button variant="main" pending={pending} onClick={onContinue}>
              {WELCOME_BACK_WORDS.next}
            </Button>
          </>
        )
      }
    />
  );
}

function MissedRow({ row }: { row: CatchUpRow }) {
  const [words, aside] =
    row.kind === "announcements"
      ? [
          WELCOME_BACK_WORDS.announcements(row.count),
          row.latest ? WELCOME_BACK_WORDS.latest(row.latest) : null,
        ]
      : row.kind === "events"
        ? [WELCOME_BACK_WORDS.events(row.count), row.next]
        : [WELCOME_BACK_WORDS.tasks(row.count), row.due];
  return (
    <li
      data-missed={row.kind}
      className="fr:flex fr:items-center fr:gap-3 fr:py-2.5"
    >
      <span className="fr:min-w-5 fr:text-title fr:font-bold fr:text-text">
        {row.count}
      </span>
      <span className="fr:shrink-0 fr:text-label fr:text-text">{words}</span>
      {aside ? (
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-right fr:text-meta fr:text-text-muted">
          {aside}
        </span>
      ) : null}
    </li>
  );
}
