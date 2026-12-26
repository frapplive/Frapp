"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { WEB_PRESS_NAME_ATTRIBUTE } from "@repo/observability";
import { timing } from "@repo/theme/tokens";
import { SHELL_WORDS } from "@repo/validation";
import {
  FRAME_ATTRIBUTE,
  FRAME_ROW_ATTRIBUTE,
} from "@/lib/shell-cache/frame-copy";
import { START_ATTRIBUTE } from "../root/watch-start";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Glass } from "../ui/glass";
import { IconButton } from "../ui/icon-button";
import { pressAttributes } from "../ui/press-name";
import { SkeletonFace, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { Window } from "../ui/window";
import { ChannelListSkeleton } from "./channel-list-skeleton";
import {
  FRAME_DEFAULT_CSS,
  FRAME_WAITS_CSS,
  FRAME_WHOLE_CSS,
} from "./frame-copy-css";
import { shellPageFor } from "./pages";
import {
  COUNCIL_ROWS,
  NAV_ROW_BASE_CLASS,
  NAV_ROW_CLASSES,
  PLACE_ROWS,
  RAIL_LINE_CLASS,
  RAIL_ROW_BASE_CLASS,
  SIDEBAR_ACTIONS_CLASS,
  SIDEBAR_HEAD_CLASS,
} from "./sidebar-look";
import { NotePane, START_NOTES_CSS, StartNotes } from "./start-notes";
import { FrappLoading } from "./system-pages";

/**
 * The app before the gate has opened: the window, the sidebar's fixed rows
 * and the page's own loading shape (Paul, 2026-12-22, "Build all five
 * steps"; pages used to stay blank until every account check answered).
 *
 * The server renders it into a static page, so it is on screen as soon as
 * all of it has been read, before any code has run. It holds nothing
 * about the account: everything a member could tell apart (the chapter, its
 * channels, their name) is a still bar. Its rows are real links, which work
 * from the first paint; New, Search, the bell and More need the app, so
 * until it runs they are only drawn.
 *
 * Which rows a member has, the chapter's colour and the member's density
 * come from this browser's own copy of the last visit, laid over the frame
 * by a script in the page (`frameCopyScript`) before it paints. A browser
 * with no copy draws a chapter's usual rows in Frapp's own colour.
 *
 * The sidebar folds to its rail by a breakpoint here, because the server
 * has no window to measure; `useWindowForm` reads the same width.
 *
 * `card` is what the gate has to say in the page's place: a check that
 * failed. Before any code runs the frame speaks for itself (`StartNotes`).
 */
export function AppFrame({ card }: { card?: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  useHandOnFocus(frame);
  useSaySlow(frame);
  return (
    <div
      ref={frame}
      {...{ [FRAME_ATTRIBUTE]: "", [START_ATTRIBUTE]: "" }}
      // The page's script may have said something here before React came.
      suppressHydrationWarning
      className="fr:contents"
    >
      <style>{FRAME_WAITS_CSS + FRAME_DEFAULT_CSS + START_NOTES_CSS}</style>
      <Window>
        <SidebarFrame held={!!card} />
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <main className="fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:gap-pane-gap">
            {card ? (
              <NotePane>{card}</NotePane>
            ) : (
              <StartNotes>
                <FrappLoading />
              </StartNotes>
            )}
          </main>
        </div>
      </Window>
      <style>{FRAME_WHOLE_CSS}</style>
    </div>
  );
}

/**
 * Says so when the app has kept the frame up for long. The page's script says
 * it before the app runs, by the same attribute, which React leaves alone.
 */
function useSaySlow(frame: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const timer = setTimeout(() => {
      // Not over a truer word: a file of the page may still be missing.
      if (frame.current?.getAttribute(START_ATTRIBUTE) === "")
        frame.current.setAttribute(START_ATTRIBUTE, "slow");
    }, timing.startSlow);
    return () => clearTimeout(timer);
  }, [frame]);
}

/**
 * Someone tabbing through the frame's rows when the app takes its place
 * stays on the row they were on, now the sidebar's own.
 */
function useHandOnFocus(frame: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const leaving = frame.current;
    return () => {
      const on = document.activeElement;
      if (!on || !leaving?.contains(on)) return;
      const name = on.getAttribute(WEB_PRESS_NAME_ATTRIBUTE);
      if (!name) return;
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            `nav [${WEB_PRESS_NAME_ATTRIBUTE}="${CSS.escape(name)}"]`,
          )
          ?.focus({ preventScroll: true });
      });
    };
  }, [frame]);
}

const MARK_BAR_CLASS =
  "fr:block fr:size-mark fr:shrink-0 fr:rounded-tile fr:bg-fill-active";

/**
 * `held` while there is a card beside it: its rows can't be pressed, because
 * with no connection one would trade Frapp for the browser's own error page.
 */
function SidebarFrame({ held }: { held: boolean }) {
  const currentRow = shellPageFor(usePathname())?.row ?? null;
  const [messages, ...places] = PLACE_ROWS;
  const rows = [messages!, ...COUNCIL_ROWS, ...places].map((row) => ({
    ...row,
    state: row.row === currentRow ? ("current" as const) : ("rest" as const),
  }));
  const moreState = currentRow === "more" ? "current" : "rest";
  const bell = (
    <IconButton label={SHELL_WORDS.notifications} quietLabel>
      <S.notifications aria-hidden="true" />
    </IconButton>
  );
  return (
    <Glass
      as="nav"
      aria-label="Frapp"
      inert={held}
      className="fr:flex fr:w-sidebar fr:shrink-0 fr:flex-col fr:rounded-pane fr:p-2.5 fr:max-rail:w-sidebar-rail fr:max-rail:items-center fr:max-rail:gap-1"
    >
      {/* The full sidebar. */}
      <div className="fr:contents fr:max-rail:hidden">
        <div inert aria-hidden="true">
          <div className={SIDEBAR_HEAD_CLASS}>
            <span className={MARK_BAR_CLASS} />
            <SkeletonLine width="medium" />
            <span className="fr:flex-1" />
            {bell}
          </div>
          <div className={SIDEBAR_ACTIONS_CLASS}>
            <Button className="fr:flex-1">
              <S.plus aria-hidden="true" className="fr:size-icon-small" />
              {SHELL_WORDS.new}
            </Button>
            <IconButton label={SHELL_WORDS.search} quietLabel surface="filled">
              <S.search aria-hidden="true" />
            </IconButton>
          </div>
        </div>
        {rows.map(({ key, href, icon: Icon, name, state }) => (
          <Link
            key={key}
            {...{ [FRAME_ROW_ATTRIBUTE]: key }}
            href={href}
            prefetch={false}
            aria-current={state === "current" ? "page" : undefined}
            {...pressAttributes(`${key} row`)}
            className={cn(
              NAV_ROW_BASE_CLASS,
              NAV_ROW_CLASSES[state],
              FOCUS_CLASS,
            )}
          >
            <Icon aria-hidden="true" className="fr:size-icon fr:shrink-0" />
            <span className="fr:min-w-0 fr:flex-1 fr:truncate">{name}</span>
          </Link>
        ))}
        <div
          aria-hidden="true"
          {...{ [FRAME_ROW_ATTRIBUTE]: "more" }}
          className={cn(
            NAV_ROW_BASE_CLASS,
            NAV_ROW_CLASSES[moreState],
            "fr:pointer-events-none",
          )}
        >
          <S.grid className="fr:size-icon fr:shrink-0" />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate">
            {SHELL_WORDS.more}
          </span>
          <S.expand className="fr:size-icon-small fr:shrink-0" />
        </div>
        <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:pt-1">
          <div
            aria-hidden="true"
            className="fr:flex fr:h-control-small fr:shrink-0 fr:items-center fr:pl-1"
          >
            <span className="fr:h-px fr:flex-1 fr:bg-line" />
          </div>
          <ChannelListSkeleton />
        </div>
        <div
          aria-hidden="true"
          className="fr:flex fr:shrink-0 fr:items-center fr:gap-2.5 fr:p-2"
        >
          <SkeletonFace />
          <SkeletonLine width="medium" />
        </div>
      </div>

      {/* The rail. */}
      <div className="fr:hidden fr:max-rail:contents">
        <div
          inert
          aria-hidden="true"
          className="fr:flex fr:flex-col fr:items-center fr:gap-1"
        >
          <div className="fr:grid fr:size-control fr:place-items-center">
            <span className={MARK_BAR_CLASS} />
          </div>
          {bell}
          <IconButton label={SHELL_WORDS.new} quietLabel>
            <S.plus aria-hidden="true" />
          </IconButton>
          <IconButton label={SHELL_WORDS.search} quietLabel>
            <S.search aria-hidden="true" />
          </IconButton>
          <span className={RAIL_LINE_CLASS} />
        </div>
        {rows.map(({ key, href, icon: Icon, name, state }) => (
          <Link
            key={key}
            {...{ [FRAME_ROW_ATTRIBUTE]: key }}
            href={href}
            prefetch={false}
            aria-label={name}
            aria-current={state === "current" ? "page" : undefined}
            {...pressAttributes(`${key} row`)}
            className={cn(
              RAIL_ROW_BASE_CLASS,
              NAV_ROW_CLASSES[state],
              FOCUS_CLASS,
            )}
          >
            <Icon aria-hidden="true" className="fr:size-icon" />
          </Link>
        ))}
        <div
          aria-hidden="true"
          {...{ [FRAME_ROW_ATTRIBUTE]: "more" }}
          className={cn(
            RAIL_ROW_BASE_CLASS,
            NAV_ROW_CLASSES[moreState],
            "fr:pointer-events-none",
          )}
        >
          <S.grid className="fr:size-icon" />
        </div>
        <span className="fr:flex-1" />
        <SkeletonFace />
      </div>
    </Glass>
  );
}
