"use client";

import { ChevronLeft, ListFilter, Search, X } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { size } from "@repo/theme/tokens";
import {
  backLabel,
  closeLabel,
  CONTROL_WORDS,
  filterButtonLabel,
  moreLabel,
  newThingLabel,
} from "@repo/validation";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { IconButton } from "./icon-button";
import { MoreMenu, type MenuEntry } from "./menu";
import { Popover } from "./popover";

/**
 * A pane's header, and the one place a page's actions live (rulebook § 2,
 * P8.1): never a row of controls under it. In reading order:
 *
 * back or title · the view switch · search · Filter · More · the one main
 * action · close.
 *
 * Every slot is optional, and what a member can't use isn't drawn. The title
 * keeps its room: as the pane narrows towards the width chat leaves it
 * (576), search folds to its symbol and Filter to its symbol, and the title
 * truncates before any control leaves the header (rulebook § 2, 11-24).
 *
 * A page under another shows where it came from: `back` draws the crumb in
 * place of the big title, and the page's own name is its content's first
 * line, drawn by the page (R3Task).
 */
const PaneHeaderNarrowContext = createContext(false);

/** Whether the header a control sits in has folded to its narrow form. */
export function usePaneHeaderNarrow(): boolean {
  return useContext(PaneHeaderNarrowContext);
}

/** Folds below this: the pane beside chat, and a little above it. */
const FOLD_WIDTH = size.paneNarrow + size.row * 2;

function useNarrow<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < FOLD_WIDTH);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, narrow };
}

export function PaneHeader({
  title,
  back,
  views,
  search,
  filter,
  more,
  action,
  onClose,
  compact = false,
  className,
}: {
  /** The page's name: the header's `h1`, and what Close and More are named for. */
  title: string;
  /** For a page under another: where back goes. Replaces the big title. */
  back?: { to: string; onBack: () => void };
  /** The page's `ViewSwitch`. */
  views?: ReactNode;
  /** The page's `SearchField` (`size="small"`). Folds to a symbol when narrow. */
  search?: ReactNode;
  /** The page's `FilterButton`. */
  filter?: ReactNode;
  /** The page's rare actions, behind "...". */
  more?: readonly MenuEntry[];
  /** The one main action: a `NewButton`, or a main `Button` that names the thing. */
  action?: ReactNode;
  /** Every page beside chat can close. */
  onClose?: () => void;
  /** The 56 header over a file or a thread, with a row-sized title. */
  compact?: boolean;
  className?: string;
}) {
  const { ref, narrow } = useNarrow<HTMLElement>();
  const [searching, setSearching] = useState(false);
  const searchSlot = useRef<HTMLDivElement | null>(null);
  const folded = narrow && Boolean(search);
  const searchOpen = folded && searching;

  useEffect(() => {
    if (searchOpen) searchSlot.current?.querySelector("input")?.focus();
  }, [searchOpen]);

  return (
    <PaneHeaderNarrowContext value={narrow}>
      <header
        ref={ref}
        className={cn(
          "fr:flex fr:shrink-0 fr:items-center fr:gap-2.5 fr:pr-4",
          compact
            ? "fr:h-pane-header-compact fr:pl-4"
            : "fr:h-pane-header fr:pl-pane-pad",
          className,
        )}
      >
        {searchOpen ? (
          <>
            <div ref={searchSlot} className="fr:min-w-0 fr:flex-1">
              {search}
            </div>
            <IconButton
              label={CONTROL_WORDS.close}
              onClick={() => setSearching(false)}
            >
              <X aria-hidden="true" />
            </IconButton>
          </>
        ) : (
          <>
            {back ? (
              <>
                <IconButton
                  label={backLabel(back.to)}
                  onClick={back.onBack}
                  className="fr:-ml-2.5"
                >
                  <ChevronLeft aria-hidden="true" />
                </IconButton>
                <h1 className="fr:sr-only">{title}</h1>
                <button
                  type="button"
                  onClick={back.onBack}
                  tabIndex={-1}
                  aria-hidden="true"
                  className={cn(
                    "fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:truncate fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-label fr:font-semibold fr:text-text-muted fr:hover:text-text",
                    FOCUS_CLASS,
                  )}
                >
                  {back.to}
                </button>
              </>
            ) : (
              <h1
                className={cn(
                  "fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate",
                  compact ? "fr:text-title" : "fr:text-display",
                )}
              >
                {title}
              </h1>
            )}
            {views}
            {search ? (
              folded ? (
                <IconButton
                  label={CONTROL_WORDS.search}
                  onClick={() => setSearching(true)}
                >
                  <Search aria-hidden="true" />
                </IconButton>
              ) : (
                <div className="fr:w-sidebar fr:min-w-0 fr:shrink">{search}</div>
              )
            ) : null}
            {filter}
            {action}
            {more ? <MoreMenu label={moreLabel(title)} entries={more} /> : null}
            {onClose ? (
              <IconButton label={closeLabel(title)} onClick={onClose}>
                <X aria-hidden="true" />
              </IconButton>
            ) : null}
          </>
        )}
      </header>
    </PaneHeaderNarrowContext>
  );
}

/**
 * The one create control (P8.2): the white main button, worded "New
 * <thing>", the same on every page. A page whose main action isn't "New"
 * uses a main `Button` that names the thing.
 */
export function NewButton({
  thing,
  ...props
}: Omit<ButtonProps, "variant" | "children"> & {
  /** What it makes, in lower case: "event", "task", "folder". */
  thing: string;
}) {
  return (
    <Button variant="main" {...props}>
      {newThingLabel(thing)}
    </Button>
  );
}

/**
 * The one Filter button (rulebook § 9): a quiet pill that opens the page's
 * filters in a popover. With filters on it wears the chapter's colour and
 * says how many, so nobody has to remember what they picked (P4.6). In a
 * folded header it is its symbol alone.
 */
const FILTER_ON_CLASS =
  "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text fr:enabled:hover:bg-accent-subtle-bg";

export function FilterButton({
  count = 0,
  children,
}: {
  /** How many filters are on. */
  count?: number;
  /** The filters: rows of `Choice`, `Picker` and `Chip`. */
  children: ReactNode;
}) {
  const narrow = usePaneHeaderNarrow();
  const on = count > 0;
  return (
    <Popover
      align="end"
      label={CONTROL_WORDS.filter}
      trigger={
        narrow ? (
          <IconButton
            label={filterButtonLabel(count)}
            className={cn(on && "fr:text-accent-text")}
          >
            <ListFilter aria-hidden="true" />
          </IconButton>
        ) : (
          <Button
            size="small"
            aria-label={filterButtonLabel(count)}
            className={cn(on && FILTER_ON_CLASS)}
          >
            <ListFilter aria-hidden="true" className="fr:size-icon-small" />
            {CONTROL_WORDS.filter}
            {on ? <span className="fr:tabular-nums">{count}</span> : null}
          </Button>
        )
      }
    >
      {children}
    </Popover>
  );
}
