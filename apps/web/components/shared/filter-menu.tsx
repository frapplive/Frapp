"use client";

import { useRef, useState } from "react";
import {
  clearFilters,
  filterValueLabel,
  filtersOn,
  hasFilterQuery,
  isFilterSearchable,
  searchFilterOptions,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { ChevronLeft, ChevronRight, ListFilter, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FOCUS_RING } from "@/components/ui/focus";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  HEADER_BADGE_FOLD,
  HEADER_BUTTON_FOLD,
  HEADER_LABEL_FOLD,
} from "@/components/ui/new-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Below this viewport a filter's options open inside the menu, in place of
 * its rows, with a Back row at the top (#6350), as Linear and Slack do on a
 * phone. A submenu beside a 240px menu needs about twice that, and at 375px
 * neither side has it: Radix flips a submenu left or right but never below,
 * so it opened half off the edge. The viewport, not the pane, decides,
 * because the submenu is placed against the viewport.
 */
const IN_PLACE_OPTIONS_QUERY = "(max-width: 639px)";

/**
 * The one way to filter a list on web (rulebook § 9,
 * `spec/ui/design-system/components.md` § Filter bar): a single Filter button
 * in the page header, beside the search field and the view switch, that
 * shows how many filters are on. It opens one menu with a row per filter
 * (Role, Status, Date added, Sort); each row opens its options, and Clear all
 * is last. Linear, GitHub and Notion filter this way. The phone draws the same
 * rows, in the same order, in a Filters sheet.
 *
 * A list that splits into two or three named sets people switch between all
 * day (Actives / Alumni, All / Unread) is a view, not a filter: plain words
 * beside the title (`ViewLabels` in `PageViews`, #5947).
 *
 * The rows are `FilterRow`s (`@repo/hooks/filter-rows`), built with
 * `anyFilterRow` where a filter's state is `null` for "any".
 */
export function FilterMenu({
  filters,
  thing,
  narrow = false,
}: {
  filters: readonly FilterRow[];
  /** What the list holds, for the button's name: "Filter members". */
  thing: string;
  /** Draws the button as an icon only, for a pane too narrow for its word. */
  narrow?: boolean;
}) {
  const on = filtersOn(filters);
  const name =
    on.length > 0 ? `Filter ${thing}, ${on.length} on` : `Filter ${thing}`;
  const count =
    on.length > 0 ? (
      <Badge
        variant="default"
        aria-hidden="true"
        // On the glyph it rides the corner; on the worded button it does
        // where the header folds that button to its glyph.
        className={
          narrow
            ? "absolute -right-1.5 -top-1.5 h-4 min-w-4 justify-center px-1"
            : HEADER_BADGE_FOLD
        }
      >
        {on.length}
      </Badge>
    ) : null;

  const [open, setOpen] = useState(false);
  const inPlace = useMediaQuery(IN_PLACE_OPTIONS_QUERY);
  // The filter whose options fill the menu, at phone widths only, and the
  // query typed there.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Crossing the breakpoint drops a drill-in, so turning a phone back
  // doesn't bring back a filter the person left.
  const [wasInPlace, setWasInPlace] = useState(inPlace);
  if (wasInPlace !== inPlace) {
    setWasInPlace(inPlace);
    setOpenKey(null);
    setQuery("");
  }
  const openFilter = inPlace
    ? (filters.find((filter) => filter.key === openKey) ?? null)
    : null;
  // Every way the menu opens or closes comes through here, so each opening
  // starts from the rows: Radix doesn't call `onOpenChange` when the search
  // field's Enter closes it.
  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setOpenKey(null);
      setQuery("");
    }
  };
  const close = () => openChange(false);
  const contentRef = useRef<HTMLDivElement>(null);
  // The panel swaps under the focused row, so focus follows it: going in, to
  // the search field, else the option that's on; coming back, to the row it
  // came from. Each selector is tried in turn, since one selector list would
  // take whichever matches first in the page.
  const focusAfterSwap = (...selectors: string[]) =>
    requestAnimationFrame(() => {
      const content = contentRef.current;
      for (const selector of selectors) {
        const target = content?.querySelector<HTMLElement>(selector);
        if (target) {
          target.focus();
          return;
        }
      }
    });
  const drillInto = (key: string) => {
    setQuery("");
    setOpenKey(key);
    focusAfterSwap(
      "[data-filter-search]",
      '[role="menuitemradio"][data-state="checked"]',
      '[role="menuitemradio"]',
    );
  };
  const back = () => {
    const from = openKey;
    setOpenKey(null);
    setQuery("");
    if (from) focusAfterSwap(`[data-filter-row="${CSS.escape(from)}"]`);
  };

  return (
    <DropdownMenu open={open} onOpenChange={openChange}>
      <DropdownMenuTrigger asChild>
        {narrow ? (
          <IconButton
            variant="secondary"
            className="relative shrink-0"
            data-filter-menu-trigger=""
            label={name}
          >
            <ListFilter className="h-4 w-4" aria-hidden="true" />
            {count}
          </IconButton>
        ) : (
          // Folds to its glyph where the header is narrow, at the same width
          // as New beside it (`HEADER_BUTTON_FOLD`), the count riding its
          // corner as the narrow glyph's does.
          <Button
            size="toolbar"
            variant="secondary"
            className={cn("relative shrink-0 gap-2", HEADER_BUTTON_FOLD)}
            data-filter-menu-trigger=""
            aria-label={name}
          >
            <ListFilter className="h-4 w-4" aria-hidden="true" />
            <span className={HEADER_LABEL_FOLD}>Filter</span>
            {count}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={contentRef}
        align="end"
        className="min-w-60"
        onEscapeKeyDown={(event) => {
          // Escape clears a query, then steps back to the rows, before it
          // closes, as a submenu's does.
          if (!openFilter) return;
          event.preventDefault();
          if (query) setQuery("");
          else back();
        }}
      >
        {openFilter ? (
          <FilterOptionsInPlace
            filter={openFilter}
            query={query}
            setQuery={setQuery}
            back={back}
            close={close}
          />
        ) : (
          <>
            {filters.map((filter) =>
              inPlace ? (
                <DropdownMenuItem
                  key={filter.key}
                  data-filter-row={filter.key}
                  className="gap-6"
                  onSelect={(event) => {
                    event.preventDefault();
                    drillInto(filter.key);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight") {
                      event.preventDefault();
                      drillInto(filter.key);
                    }
                  }}
                >
                  <FilterRowLabel filter={filter} />
                  <ChevronRight
                    className="ml-auto text-muted-foreground"
                    aria-hidden="true"
                  />
                </DropdownMenuItem>
              ) : (
                <FilterSubmenu key={filter.key} filter={filter} close={close} />
              ),
            )}
            {on.length > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => clearFilters(filters)}>
                  Clear all
                </DropdownMenuItem>
              </>
            ) : null}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One filter's row and its options in a submenu beside the menu. */
function FilterSubmenu({
  filter,
  close,
}: {
  filter: FilterRow;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <DropdownMenuSub onOpenChange={(open) => !open && setQuery("")}>
      <DropdownMenuSubTrigger className="gap-6">
        <FilterRowLabel filter={filter} />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="max-h-80 overflow-y-auto"
        onEscapeKeyDown={(event) => {
          if (!query) return;
          event.preventDefault();
          setQuery("");
        }}
      >
        <FilterOptions
          filter={filter}
          query={query}
          setQuery={setQuery}
          close={close}
        />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * A filter's options in the menu itself, at phone widths: a Back row named
 * for the filter, then the same options its submenu holds. Escape clears a
 * query, then goes back; Left arrow goes back from any row but the search
 * field. The menu holds the query, as its Escape handler reads it.
 */
function FilterOptionsInPlace({
  filter,
  query,
  setQuery,
  back,
  close,
}: {
  filter: FilterRow;
  query: string;
  setQuery: (query: string) => void;
  back: () => void;
  close: () => void;
}) {
  return (
    <div
      className="max-h-80 overflow-y-auto"
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          back();
        }
      }}
    >
      <DropdownMenuItem
        className="font-medium"
        aria-label={`Back to filters from ${filter.label}`}
        onSelect={(event) => {
          event.preventDefault();
          back();
        }}
      >
        <ChevronLeft className="text-muted-foreground" aria-hidden="true" />
        {filter.label}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <FilterOptions
        filter={filter}
        query={query}
        setQuery={setQuery}
        close={close}
      />
    </div>
  );
}

/** A filter's row: its name, and the value it holds. */
function FilterRowLabel({ filter }: { filter: FilterRow }) {
  return (
    <>
      <span className="flex-1">{filter.label}</span>
      <span className="text-muted-foreground">{filterValueLabel(filter)}</span>
    </>
  );
}

/**
 * One filter's options, in its submenu or in place. Past
 * `FILTER_SEARCH_THRESHOLD` options (the "any" row not counted) the list gets
 * a type-to-filter field (#3970: a chapter imported from Discord can carry
 * 100+ roles, and scrolling for one is slow). It searches as the phone's
 * `FilterSheet` does, by the shared `searchFilterOptions`: word starts, and
 * the "any" row steps aside while a query is typed. Enter picks the first
 * match; Escape clears a query before it closes.
 */
function FilterOptions({
  filter,
  query,
  setQuery,
  close,
}: {
  filter: FilterRow;
  query: string;
  setQuery: (query: string) => void;
  close: () => void;
}) {
  const searchable = isFilterSearchable(filter);
  const typed = hasFilterQuery(query);
  const shown = searchFilterOptions(filter, query);
  return (
    <>
      {searchable ? (
        <Input
          data-filter-search=""
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // The menu's typeahead would take these keys; arrows and Escape
          // still reach it.
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              const first = shown[0];
              if (typed && first) {
                filter.onChange(first.value);
                close();
              }
            }
            if (
              !["ArrowDown", "ArrowUp", "Escape", "Tab"].includes(event.key)
            ) {
              event.stopPropagation();
            }
          }}
          placeholder={`Search ${filter.label.toLowerCase()}`}
          aria-label={`Search ${filter.label.toLowerCase()}`}
          className="mb-1 h-control-row"
        />
      ) : null}
      <DropdownMenuRadioGroup
        value={filter.value}
        onValueChange={filter.onChange}
      >
        {shown.map((option) => (
          <DropdownMenuRadioItem key={option.value} value={option.value}>
            {option.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {searchable && shown.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No matches</p>
      ) : null}
    </>
  );
}

/**
 * The filters that are on, as small removable chips just under the page
 * header, with Clear all; nothing at all while none are on. Baymard's testing
 * found people lose track when applied filters hide behind the button, so the
 * button's count alone is not enough. Pass the same `filters` as `FilterMenu`.
 */
export function ActiveFilterChips({
  filters,
}: {
  filters: readonly FilterRow[];
}) {
  const on = filtersOn(filters);
  if (on.length === 0) return null;
  // The pressed chip unmounts, so focus moves to the next chip, else the
  // Filter button, instead of falling to the top of the page.
  const keepFocus = (from: HTMLElement, clearsAll: boolean) => {
    const row = from.parentElement;
    const chips = row
      ? Array.from(row.querySelectorAll<HTMLElement>("[data-filter-chip]"))
      : [];
    const next = clearsAll ? undefined : chips.find((chip) => chip !== from);
    requestAnimationFrame(() => {
      const target =
        next && next.isConnected
          ? next
          : document.querySelector<HTMLElement>("[data-filter-menu-trigger]");
      target?.focus();
    });
  };
  return (
    <div
      role="group"
      className="flex flex-wrap items-center gap-1.5"
      aria-label="Filters on"
    >
      {on.map((filter) => {
        const current = filterValueLabel(filter);
        return (
          <button
            key={filter.key}
            type="button"
            data-filter-chip=""
            onClick={(event) => {
              keepFocus(event.currentTarget, false);
              filter.onChange(filter.anyValue);
            }}
            aria-label={`Remove filter ${filter.label}: ${current}`}
            className={cn(
              "inline-flex h-control-chip items-center gap-1 rounded-full border border-border bg-card px-2.5 text-caption text-foreground transition hover:bg-card-hover",
              FOCUS_RING,
            )}
          >
            <span className="text-muted-foreground">{filter.label}</span>
            {current}
            <X className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
          </button>
        );
      })}
      {on.length > 1 ? (
        <button
          type="button"
          onClick={(event) => {
            keepFocus(event.currentTarget, true);
            clearFilters(filters);
          }}
          className={cn(
            "h-control-chip rounded-full px-2 text-caption text-muted-foreground hover:text-foreground",
            FOCUS_RING,
          )}
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}
