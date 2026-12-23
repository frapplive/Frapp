"use client";

import type { ReactNode } from "react";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { FIND_CHAPTER_WORDS, JOIN_WORDS } from "@repo/validation";
import { SYSTEM_AVATAR_SRC } from "../chat/row-people";
import { cn } from "../ui/cn";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { Window } from "../ui/window";

/** The one column, in the head and in what scrolls under it. */
const COLUMN_CLASS =
  "fr:flex fr:w-pane-narrow fr:max-w-full fr:flex-col fr:px-2";

/**
 * The frame of every onboarding page that asks one thing, on web (#8311):
 * sign-in's email and code steps, Find your chapter and Add your chapter.
 * The phone's `onboarding-frame.tsx`: a bar (Frapp's mark and name, or the
 * way back, with the account's menu at its end), the title and the line
 * under it, whatever the page pins under them (a form, the search), then the
 * content scrolling beneath. The phone's frame also holds a button over the
 * keyboard; here a form's button sits under its fields.
 *
 * It is one column in the middle of the window, on the wash, with none of
 * the app around it. The column starts at the top and everything above the
 * content keeps its place: nothing here is centred on, measured from or
 * fitted to what is left over, so an answer arriving or a keystroke moves
 * only what is under the search (Paul, 2026-12-19: "Typing moves the search
 * card around as results change", "Pages jump all over the place with
 * typing"). The frames it replaced set the words beside a house and centred
 * both on the window, so every answer moved them.
 */
export function OnboardingFrame({
  label,
  layers,
  ...step
}: OnboardingStepParts & {
  /** What this page is, for a screen reader. */
  label: string;
  /**
   * What opens over the page (a dialog), mounted inside the window so it
   * portals into the window's layer host.
   */
  layers?: ReactNode;
}) {
  return (
    <Window>
      <main aria-label={label} className={ONBOARDING_MAIN_CLASS}>
        <OnboardingStep {...step} />
      </main>
      {layers}
    </Window>
  );
}

/** The page inside the window: a column of the head and what scrolls. */
export const ONBOARDING_MAIN_CLASS =
  "fr:relative fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:flex-col";

type OnboardingStepParts = {
  title: string;
  /** Under the title: who a code went to. */
  line?: string | null;
  /** A step inside the page: the bar leads with the way back. */
  onBack?: () => void;
  /** The account's menu, at the bar's end. */
  more?: readonly MenuEntry[];
  /** Under the title and never scrolled: the search, a step's form. */
  pinned?: ReactNode;
  children?: ReactNode;
};

/**
 * The frame's two parts, the head and what scrolls under it, for a page that
 * holds the window itself: sign-in, whose first screen and steps share one.
 * They are the children of a column (`ONBOARDING_MAIN_CLASS`).
 */
export function OnboardingStep({
  title,
  line,
  onBack,
  more,
  pinned,
  children,
}: OnboardingStepParts) {
  return (
    <>
      {/* The head keeps the room the content's scroll bar takes, so the
          search and the rows under it share their edges. */}
      <header
        data-scroll-gutter
        className="fr:flex fr:shrink-0 fr:justify-center fr:overflow-hidden"
      >
        <div className={cn(COLUMN_CLASS, "fr:gap-3 fr:pt-2")}>
          <div className="fr:flex fr:min-h-control-large fr:items-center fr:justify-between">
            {onBack ? (
              <IconButton label={JOIN_WORDS.back} onClick={onBack}>
                <S.back aria-hidden="true" />
              </IconButton>
            ) : (
              <FrappLockup />
            )}
            {more ? (
              <MoreMenu label={FIND_CHAPTER_WORDS.account} entries={more} />
            ) : null}
          </div>
          <div className="fr:flex fr:flex-col fr:gap-1.5">
            <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
              {title}
            </h1>
            {line ? (
              <p className="fr:m-0 fr:text-body fr:text-text-muted">{line}</p>
            ) : null}
          </div>
          {pinned}
        </div>
      </header>
      <div
        data-scroll-gutter
        className="fr:flex fr:min-h-0 fr:flex-1 fr:justify-center fr:overflow-y-auto"
      >
        <div className={cn(COLUMN_CLASS, "fr:h-fit fr:gap-5 fr:pt-4 fr:pb-6")}>
          {children}
        </div>
      </div>
    </>
  );
}

/**
 * Frapp's mark and its name side by side: what the bar leads with, and, a
 * size up, what stands over the first screen. The mark keeps its own
 * colours, never the chapter's (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup({ large = false }: { large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={SIGN_IN_WORDS.eyebrow}
      className="fr:flex fr:items-center fr:gap-2"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed brand raster, as chat's system avatar draws it. */}
      <img
        src={SYSTEM_AVATAR_SRC}
        alt=""
        className={cn(
          "fr:rounded-control",
          large ? "fr:size-control" : "fr:size-control-small",
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          "fr:font-bold fr:text-text",
          large ? "fr:text-display" : "fr:text-title",
        )}
      >
        {SIGN_IN_WORDS.eyebrow}
      </span>
    </div>
  );
}
