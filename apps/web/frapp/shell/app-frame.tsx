"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SHELL_PLACE_NAMES, SHELL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Glass } from "../ui/glass";
import { IconButton } from "../ui/icon-button";
import { pressAttributes } from "../ui/press-name";
import { SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { Window } from "../ui/window";
import { ChannelListSkeleton } from "./channel-list-skeleton";
import { shellPageFor } from "./pages";
import {
  NAV_ROW_BASE_CLASS,
  NAV_ROW_CLASSES,
  PLACES,
  RAIL_LINE_CLASS,
  RAIL_ROW_BASE_CLASS,
  ROW_PLACES,
  SIDEBAR_ACTIONS_CLASS,
  SIDEBAR_HEAD_CLASS,
} from "./sidebar-look";
import { FrappLoading } from "./system-pages";

/**
 * The app before the gate has opened: the window, the sidebar's fixed rows
 * and the page's own loading shape (Paul, 2026-12-22, "Build all five
 * steps"; pages used to stay blank until every account check answered).
 *
 * The server renders it, so it is on screen as soon as the page's first
 * bytes are, before any code has run. It holds nothing about the account:
 * the places are the same words for everyone, and everything a member could
 * tell apart (the chapter, its channels, their name) is a still bar. Its
 * rows are real links, which work from the first paint; New, Search and the
 * bell need the app, so until it runs they are only drawn.
 *
 * The sidebar folds to its rail by a breakpoint here, because the server
 * has no window to measure; `useWindowForm` reads the same width.
 */
export function AppFrame() {
  return (
    <Window>
      <SidebarFrame />
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
        <main className="fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:gap-pane-gap">
          <FrappLoading />
        </main>
      </div>
    </Window>
  );
}

const FACE_BAR_CLASS =
  "fr:block fr:size-face-medium fr:shrink-0 fr:rounded-full fr:bg-fill-active";
const MARK_BAR_CLASS =
  "fr:block fr:size-mark fr:shrink-0 fr:rounded-tile fr:bg-fill-active";

function SidebarFrame() {
  const currentRow = shellPageFor(usePathname())?.row ?? null;
  const rows = ROW_PLACES.map((place) => ({
    place,
    ...PLACES[place],
    name: SHELL_PLACE_NAMES[place],
    state:
      PLACES[place].row === currentRow
        ? ("current" as const)
        : ("rest" as const),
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
            <IconButton label={SHELL_WORDS.search} quietLabel edge="outlined">
              <S.search aria-hidden="true" />
            </IconButton>
          </div>
        </div>
        {rows.map(({ place, href, icon: Icon, name, state }) => (
          <Link
            key={place}
            href={href}
            prefetch={false}
            aria-current={state === "current" ? "page" : undefined}
            {...pressAttributes(`${place} row`)}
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
          className={cn(NAV_ROW_BASE_CLASS, NAV_ROW_CLASSES[moreState])}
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
          <span className={FACE_BAR_CLASS} />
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
        {rows.map(({ place, href, icon: Icon, name, state }) => (
          <Link
            key={place}
            href={href}
            prefetch={false}
            aria-label={name}
            aria-current={state === "current" ? "page" : undefined}
            {...pressAttributes(`${place} row`)}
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
          className={cn(RAIL_ROW_BASE_CLASS, NAV_ROW_CLASSES[moreState])}
        >
          <S.grid className="fr:size-icon" />
        </div>
        <span className="fr:flex-1" />
        <span aria-hidden="true" className={FACE_BAR_CLASS} />
      </div>
    </Glass>
  );
}
