"use client";

import type { CSSProperties, ReactNode } from "react";
import { useWindowForm } from "../../shell/use-window-form";
import { cn } from "../../ui/cn";
import { Window } from "../../ui/window";

/**
 * What every join screen stands on (`N-WebDesktop`'s laptop invite, `M-Join`
 * at a phone's width): the window with Frapp's wash, the house, and the
 * words and ways in. A laptop puts the house on the left and the words on
 * the right; a narrow window stacks them, the words over the house and the
 * panel under it, as the phone does. Nothing of the app is around it: no
 * sidebar, no shell.
 */
export function JoinFrame({
  label,
  heading,
  house,
  panel,
  accent,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  /** The eyebrow, the title and the line under it. */
  heading: ReactNode;
  /** The house, drawn at the width the frame gives it. */
  house: (width: number) => ReactNode;
  /** The count and the buttons. */
  panel: ReactNode;
  /**
   * The chapter's palette (`chapterAccentVars`), for a house in its colour:
   * the founder's, live as they pick it (Cutover 4.4, #6562).
   */
  accent?: CSSProperties;
}) {
  const form = useWindowForm();
  const stacked = form === "rail";
  return (
    <Window accent={accent}>
      <main
        aria-label={label}
        className={cn(
          "fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:overflow-y-auto",
          stacked
            ? "fr:flex-col fr:items-stretch fr:gap-6 fr:py-4"
            : "fr:items-center fr:justify-center fr:gap-12",
        )}
      >
        {stacked ? (
          <>
            <div className="fr:flex fr:flex-col fr:gap-2">{heading}</div>
            <div className="fr:flex fr:justify-center">{house(300)}</div>
            <div className="fr:mt-auto fr:flex fr:flex-col fr:gap-3 fr:rounded-pane fr:border fr:border-line fr:bg-pane fr:p-pane-pad">
              {panel}
            </div>
          </>
        ) : (
          <>
            <div className="fr:shrink-0">{house(380)}</div>
            <div className="fr:flex fr:w-dialog fr:max-w-full fr:shrink-0 fr:flex-col fr:gap-5">
              <div className="fr:flex fr:flex-col fr:gap-2">{heading}</div>
              <div className="fr:flex fr:flex-col fr:gap-3">{panel}</div>
            </div>
          </>
        )}
      </main>
    </Window>
  );
}

/** The eyebrow, title and line every join screen opens with. */
export function JoinHeading({
  eyebrow,
  title,
  line,
  lead,
  gold = false,
}: {
  eyebrow: string;
  title: string;
  line?: string | null;
  /** The face or mark beside the line. */
  lead?: ReactNode;
  /** Frapp speaking, before it knows the chapter: the eyebrow is gold. */
  gold?: boolean;
}) {
  return (
    <>
      <p
        className={cn(
          "fr:m-0 fr:text-meta fr:font-semibold",
          gold ? "fr:text-house-gold" : "fr:text-text-muted",
        )}
      >
        {eyebrow}
      </p>
      <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
        {title}
      </h1>
      {line ? (
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted">
          {lead}
          <span className="fr:min-w-0 fr:truncate">{line}</span>
        </p>
      ) : null}
    </>
  );
}
