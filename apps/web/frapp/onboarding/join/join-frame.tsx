"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { HOUSE_SMALLEST } from "@repo/validation/house-layout";
import { SYSTEM_AVATAR_SRC } from "../../chat/row-people";
import { useWindowForm } from "../../shell/use-window-form";
import { cn } from "../../ui/cn";
import { Window } from "../../ui/window";

/**
 * What every join screen stands on (`N-WebDesktop`'s laptop invite, `M-Join`
 * at a phone's width): the window with Frapp's wash, the house, and the
 * words and ways in. A laptop puts the house on the left and the words on
 * the right; a narrow window stacks them, the words over the house and the
 * panel under it, as the phone does. Stacked, the house takes the height the
 * words and the panel leave it (`HouseSlot`), so the screen never scrolls.
 * `keepHouse` is for a screen whose house slot is what it is about (the
 * chapter street): it is drawn whole and the page scrolls instead. Nothing of
 * the app is around it: no sidebar, no shell.
 */
export function JoinFrame({
  label,
  heading,
  house,
  panel,
  keepHouse = false,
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
  /** The house slot is the screen's content, not its picture: never fitted or set aside. */
  keepHouse?: boolean;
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
            {keepHouse ? (
              <div className="fr:flex fr:justify-center">{house(300)}</div>
            ) : (
              <HouseSlot>{house(300)}</HouseSlot>
            )}
            <div className="fr:flex fr:flex-col fr:gap-3 fr:rounded-pane fr:border fr:border-line fr:bg-pane fr:p-pane-pad">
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

/**
 * The stacked house, shrunk to the height left between the words and the
 * panel, never grown past the width it was drawn at. Paul, 2026-12-18: the
 * first screen must not scroll.
 */
function HouseSlot({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const drawn = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, shown: true });
  useEffect(() => {
    const room = slot.current;
    const inner = drawn.current;
    if (!room || !inner || typeof ResizeObserver === "undefined") return;
    // Either can change: the window (the slot) or the house itself, as when
    // the chapter's house replaces the blueprint drawn while it loaded. A
    // scale leaves the layout height alone, so `offsetHeight` is its own.
    const observer = new ResizeObserver(() => {
      const natural = inner.offsetHeight;
      if (natural === 0) return;
      const scale = Math.min(1, room.clientHeight / natural);
      setFit({ scale, shown: natural * scale >= HOUSE_SMALLEST });
    });
    observer.observe(room);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={slot}
      className="fr:flex fr:min-h-0 fr:flex-1 fr:items-center fr:justify-center fr:overflow-hidden"
    >
      <div
        ref={drawn}
        className={cn("fr:origin-center", !fit.shown && "fr:invisible")}
        style={{ scale: fit.scale }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The words every join screen opens with: the eyebrow, the title and the
 * line under it. The first screens (sign-in and Welcome back) stand a mark
 * over them, Frapp's or the chapter's.
 */
export function JoinHeading({
  eyebrow,
  title,
  line,
  lead,
  mark,
  gold = false,
}: {
  eyebrow?: string | null;
  title: string;
  line?: string | null;
  /** The face or mark beside the line. */
  lead?: ReactNode;
  /** A mark over the words, which centres them (`FrappMark`, `ChapterMark`). */
  mark?: ReactNode;
  /** Frapp speaking, before it knows the chapter: the eyebrow is gold. */
  gold?: boolean;
}) {
  const centred = mark !== undefined;
  return (
    <>
      {mark ? (
        <div className="fr:mb-2 fr:flex fr:justify-center">{mark}</div>
      ) : null}
      {eyebrow ? (
        <p
          className={cn(
            "fr:m-0 fr:text-meta fr:font-semibold",
            gold ? "fr:text-house-gold" : "fr:text-text-muted",
            centred && "fr:text-center",
          )}
        >
          {eyebrow}
        </p>
      ) : null}
      <h1
        className={cn(
          "fr:m-0 fr:text-display fr:font-bold fr:text-text",
          centred && "fr:text-center",
        )}
      >
        {title}
      </h1>
      {line ? (
        <p
          className={cn(
            "fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted",
            centred && "fr:justify-center",
          )}
        >
          {lead}
          <span className="fr:min-w-0 fr:truncate">{line}</span>
        </p>
      ) : null}
    </>
  );
}

/**
 * Frapp's mark, the crest gold on charcoal as the app icon draws it, over
 * the first screen's words before Frapp knows the chapter. The mark keeps
 * its own colours, never the chapter's (`spec/ui/brand-identity.md` § 2).
 * The phone's `FrappMark` likewise.
 */
export function FrappMark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed 180px brand raster, as chat's system avatar draws it.
    <img
      src={SYSTEM_AVATAR_SRC}
      alt={SIGN_IN_WORDS.eyebrow}
      className="fr:size-face-large fr:rounded-tile"
    />
  );
}
