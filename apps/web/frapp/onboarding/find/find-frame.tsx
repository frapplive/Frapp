"use client";

import type { ReactNode } from "react";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { FIND_CHAPTER_WORDS } from "@repo/validation";
import { SYSTEM_AVATAR_SRC } from "../../chat/row-people";
import { cn } from "../../ui/cn";
import { IconButton } from "../../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../../ui/menu";
import { S } from "../../ui/symbol";
import { Window } from "../../ui/window";

/** The one column, in the head and in what scrolls under it. */
const COLUMN_CLASS =
  "fr:flex fr:w-pane-narrow fr:max-w-full fr:flex-col fr:px-2";

/**
 * The frame of Find your chapter and Add your chapter on web (#8311), the
 * phone's `find-frame.tsx`: a bar (Frapp's mark and name, or the way back,
 * with the account's menu at its end), the title, whatever the page pins
 * under it (the search), then the content scrolling beneath. The phone's
 * frame also holds a button over the keyboard; here a form's button sits
 * under its rows, in the content.
 *
 * It is one column in the middle of the window, on the wash, with none of
 * the app around it. The column starts at the top and everything above the
 * content keeps its place: nothing here is centred on, measured from or
 * fitted to what is left over, so an answer arriving or a keystroke moves
 * only what is under the search (Paul, 2026-12-19: "Typing moves the search
 * card around as results change", "Pages jump all over the place with
 * typing"). The frame it replaced set the search beside a house and centred
 * both on the window, so every answer moved them.
 */
export function FindFrame({
  label,
  title,
  onBack,
  more,
  pinned,
  layers,
  children,
}: {
  /** What this page is, for a screen reader. */
  label: string;
  title: string;
  /** A step inside the page: the bar leads with the way back. */
  onBack?: () => void;
  /** The account's menu, at the bar's end. */
  more?: readonly MenuEntry[];
  /** Under the title and never scrolled: the search. */
  pinned?: ReactNode;
  /**
   * What opens over the page (a dialog), mounted inside the window so it
   * portals into the window's layer host.
   */
  layers?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Window>
      <main
        aria-label={label}
        className="fr:relative fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:flex-col"
      >
        {/* The head keeps the room the content's scroll bar takes, so the
            search and the rows under it share their edges. */}
        <header
          data-scroll-gutter
          className="fr:flex fr:shrink-0 fr:justify-center fr:overflow-hidden"
        >
          <div className={cn(COLUMN_CLASS, "fr:gap-3 fr:pt-2")}>
            <div className="fr:flex fr:min-h-control-large fr:items-center fr:justify-between">
              {onBack ? (
                <IconButton label={FIND_CHAPTER_WORDS.back} onClick={onBack}>
                  <S.back aria-hidden="true" />
                </IconButton>
              ) : (
                <div className="fr:flex fr:items-center fr:gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a fixed brand raster, as chat's system avatar draws it. */}
                  <img
                    src={SYSTEM_AVATAR_SRC}
                    alt=""
                    className="fr:size-control-small fr:rounded-control"
                  />
                  <span className="fr:text-title fr:font-bold fr:text-text">
                    {SIGN_IN_WORDS.eyebrow}
                  </span>
                </div>
              )}
              {more ? (
                <MoreMenu label={FIND_CHAPTER_WORDS.account} entries={more} />
              ) : null}
            </div>
            <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
              {title}
            </h1>
            {pinned}
          </div>
        </header>
        <div
          data-scroll-gutter
          className="fr:flex fr:min-h-0 fr:flex-1 fr:justify-center fr:overflow-y-auto"
        >
          <div
            className={cn(COLUMN_CLASS, "fr:h-fit fr:gap-5 fr:pt-4 fr:pb-6")}
          >
            {children}
          </div>
        </div>
      </main>
      {layers}
    </Window>
  );
}
