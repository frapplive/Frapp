"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { Star } from "lucide-react";
import {
  useGifFavorites,
  useGifSearch,
  useToggleGifFavorite,
  type GifResult,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { webSize, webSpace } from "@repo/theme/tokens";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { Popover } from "../ui/popover";
import { Tabs } from "../ui/segments";
import { EmptyLine, ErrorCard } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * The GIF picker (#4631, R6Composer): the composer's plus opens it, as the
 * emoji panel's twin, the same width and floating over the field. Trending
 * GIFs until the member types, then search, in two columns at their own
 * heights, with more loaded on scroll and a retry where more didn't load.
 * One click sends; there is no preview and no caption. Search and Favorites
 * (#5772): a star on a GIF keeps it, shown on hover or focus and kept once
 * starred. Behavior: `spec/behavior/chat/README.md` § GIFs.
 *
 * It floats from `anchor` (the composer's field row), not from a button of
 * its own: the plus's menu row opens it, or, where a GIF is all the plus
 * holds (a thread's reply), the plus toggles it from inside that row.
 */
export function GifPicker({
  anchor,
  open,
  onOpenChange,
  provider,
  onPick,
  keepOpenOn,
  onClosed,
}: {
  anchor: ReactElement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The provider's name, for the field's "Search KLIPY". */
  provider: string;
  onPick: (gif: GifResult) => void;
  /** A control inside the anchor that toggles it: a press there isn't outside. */
  keepOpenOn?: RefObject<HTMLElement | null>;
  /** After it closes, in place of handing the focus to a trigger it hasn't. */
  onClosed?: () => void;
}) {
  return (
    <Popover
      anchor={anchor}
      onInteractOutside={(event) => {
        const target = event.target;
        if (target instanceof Node && keepOpenOn?.current?.contains(target)) {
          event.preventDefault();
        }
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        onClosed?.();
      }}
      open={open}
      onOpenChange={onOpenChange}
      side="top"
      align="start"
      padded={false}
      label={GIF_PICKER_WORDS.label}
    >
      {open ? (
        <GifPanel
          provider={provider}
          onPick={(gif) => {
            onOpenChange(false);
            onPick(gif);
          }}
        />
      ) : null}
    </Popover>
  );
}

/** The board's GIF symbol: the letters in a frame, as no picture says "GIF". */
export function GifSymbol({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3.5 6h17v12h-17z" />
      <path d="M9.5 10.3H7.3v3.4h2.2v-1.4" />
      <path d="M12.3 10.3v3.4" />
      <path d="M17 10.3h-2.2v3.4" />
      <path d="M14.8 12.2h1.7" />
    </svg>
  );
}

type GifTab = "search" | "favorites";

/** Two columns across the popover, inside its inset, with a gap between. */
const TILE_WIDTH = (webSize.popover - webSpace[3] * 2 - webSpace[2]) / 2;

function GifPanel({
  provider,
  onPick,
}: {
  provider: string;
  onPick: (gif: GifResult) => void;
}) {
  const [tab, setTab] = useState<GifTab>("search");
  const [query, setQuery] = useState("");
  const search = useGifSearch(query, tab === "search");
  const favorites = useGifFavorites();
  const toggle = useToggleGifFavorite();

  const star = (gif: GifResult) => {
    const starred = !favorites.isStarred(gif.id);
    toggle.mutate(
      { gif, starred },
      {
        onError: (error) =>
          toast({
            line: `${starred ? GIF_PICKER_WORDS.starFailed : GIF_PICKER_WORDS.unstarFailed}. ${errorCopy(error)}`,
          }),
      },
    );
  };

  const grid = (results: readonly GifResult[]) => (
    <GifColumns
      results={results}
      dimmed={tab === "search" && search.isSearching}
      isStarred={favorites.isStarred}
      onStar={star}
      onPick={onPick}
    />
  );

  return (
    <Tabs
      label={GIF_PICKER_WORDS.label}
      value={tab}
      onChange={setTab}
      className="fr:gap-2 fr:px-3 fr:pt-3"
      tabs={[
        {
          value: "search",
          label: GIF_PICKER_WORDS.search,
          content: (
            <div className="fr:flex fr:flex-col fr:gap-2">
              <SearchField
                value={query}
                onChange={setQuery}
                label={GIF_PICKER_WORDS.field(provider)}
                placeholder={GIF_PICKER_WORDS.field(provider)}
                size="base"
                autoFocus
              />
              <GifScroller
                resetKey={query}
                busy={search.isLoading || search.isSearching}
                hasMore={search.hasNextPage}
                loadingMore={search.isFetchingNextPage}
                moreFailed={search.isFetchNextPageError}
                onMore={() => void search.fetchNextPage()}
              >
                {search.isError && search.results.length === 0 ? (
                  <ErrorCard
                    title={GIF_PICKER_WORDS.failed}
                    onRetry={() => void search.refetch()}
                  />
                ) : search.isLoading ? (
                  <GifSkeleton />
                ) : search.results.length === 0 ? (
                  <EmptyLine>
                    {GIF_PICKER_WORDS.noMatch(query.trim())}
                  </EmptyLine>
                ) : (
                  grid(search.results)
                )}
              </GifScroller>
            </div>
          ),
        },
        {
          value: "favorites",
          label: GIF_PICKER_WORDS.favorites,
          content: (
            <GifScroller resetKey="favorites" busy={favorites.isLoading}>
              {favorites.isError ? (
                <ErrorCard
                  title={GIF_PICKER_WORDS.favoritesFailed}
                  onRetry={() => void favorites.refetch()}
                />
              ) : favorites.isLoading ? (
                <GifSkeleton />
              ) : favorites.favorites.length === 0 ? (
                <EmptyLine>{GIF_PICKER_WORDS.noFavorites}</EmptyLine>
              ) : (
                grid(favorites.favorites)
              )}
            </GifScroller>
          ),
        },
      ]}
    />
  );
}

/**
 * The list's box, at the emoji list's height so the two panels match, and
 * the next page when its foot comes into view. Not after a failed load: a
 * fresh observer fires at once, so it would retry in a loop; the button at
 * the foot retries instead.
 */
function GifScroller({
  resetKey,
  busy,
  hasMore = false,
  loadingMore = false,
  moreFailed = false,
  onMore,
  children,
}: {
  resetKey: string;
  busy: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  moreFailed?: boolean;
  onMore?: () => void;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = foot.current;
    if (!onMore || !target || !hasMore || moreFailed) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loadingMore) {
          onMore();
        }
      },
      { root: viewport.current, rootMargin: "120px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, moreFailed, onMore]);
  // A new search starts at the top.
  useEffect(() => {
    viewport.current?.scrollTo?.({ top: 0 });
  }, [resetKey]);
  return (
    <div
      ref={viewport}
      aria-busy={busy || undefined}
      className="fr:-mx-3 fr:h-picker-list fr:overflow-y-auto fr:px-3 fr:pb-3"
    >
      {children}
      {moreFailed && onMore ? (
        <div className="fr:flex fr:justify-center fr:pt-2">
          <Button variant="quiet" size="small" onClick={onMore}>
            {GIF_PICKER_WORDS.moreFailed}
          </Button>
        </div>
      ) : null}
      <div ref={foot} aria-hidden="true" className="fr:h-px" />
    </div>
  );
}

/** Each GIF goes in the shorter column, so the two stay level. */
function intoColumns(results: readonly GifResult[]): GifResult[][] {
  const columns: GifResult[][] = [[], []];
  const heights = [0, 0];
  for (const gif of results) {
    const column = heights[0]! <= heights[1]! ? 0 : 1;
    columns[column]!.push(gif);
    heights[column]! += tileHeight(gif) + webSpace[2];
  }
  return columns;
}

/** A tile's height at its own shape, held between a row's and a photo's. */
function tileHeight(gif: GifResult): number {
  const { width, height } = gif.preview;
  const natural = (TILE_WIDTH * height) / Math.max(width, 1);
  return Math.round(Math.min(Math.max(natural, webSize.row), webSize.photo * 1.5));
}

function GifColumns({
  results,
  dimmed,
  isStarred,
  onStar,
  onPick,
}: {
  results: readonly GifResult[];
  dimmed: boolean;
  isStarred: (id: string) => boolean;
  onStar: (gif: GifResult) => void;
  onPick: (gif: GifResult) => void;
}) {
  const columns = useMemo(() => intoColumns(results), [results]);
  return (
    // The last results stay while the next search loads, dimmed in place,
    // so the grid never flashes empty.
    <div
      className={cn(
        "fr:flex fr:items-start fr:gap-2 fr:transition-opacity fr:duration-micro",
        dimmed && "fr:opacity-pressed",
      )}
    >
      {columns.map((column, index) => (
        <ul
          key={index}
          className="fr:m-0 fr:flex fr:min-w-0 fr:flex-1 fr:list-none fr:flex-col fr:gap-2 fr:p-0"
        >
          {column.map((gif) => (
            <li key={gif.id} className="fr:group fr:relative">
              <button
                type="button"
                onClick={() => onPick(gif)}
                aria-label={GIF_PICKER_WORDS.send(gif.title)}
                className={cn(
                  "fr:block fr:w-full fr:cursor-pointer fr:overflow-hidden fr:rounded-tile fr:border-0 fr:bg-fill-active fr:p-0",
                  FOCUS_CLASS,
                )}
                style={{ height: tileHeight(gif) }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- the provider's animated WebP, hotlinked; Next's image optimiser would re-encode it. */}
                <img
                  src={gif.preview.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="fr:block fr:size-full fr:object-cover"
                />
              </button>
              <StarButton
                starred={isStarred(gif.id)}
                onPress={() => onStar(gif)}
              />
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

function StarButton({
  starred,
  onPress,
}: {
  starred: boolean;
  onPress: () => void;
}) {
  const label = starred ? GIF_PICKER_WORDS.unstar : GIF_PICKER_WORDS.star;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-pressed={starred}
      aria-label={label}
      className={cn(
        "fr:absolute fr:top-1 fr:right-1 fr:size-control-small fr:cursor-pointer fr:place-items-center fr:rounded-button fr:border-0 fr:bg-float fr:p-0 fr:text-text",
        // Kept once starred; otherwise while its GIF is under the pointer or
        // holds the keyboard's focus, as the message toolbar shows.
        starred
          ? "fr:grid"
          : "fr:hidden fr:group-hover:grid fr:group-focus-within:grid",
        FOCUS_CLASS,
      )}
    >
      <Star
        aria-hidden="true"
        className={cn(
          "fr:size-icon-small",
          starred && "fr:fill-current fr:text-warn",
        )}
      />
    </button>
  );
}

function GifSkeleton() {
  return (
    <div className="fr:flex fr:gap-2" aria-hidden="true">
      {[0, 1].map((column) => (
        <div key={column} className="fr:flex fr:flex-1 fr:flex-col fr:gap-2">
          {[0, 1, 2].map((row) => (
            <span
              key={row}
              className={cn(
                "fr:block fr:rounded-tile fr:bg-fill-active",
                (row + column) % 2 ? "fr:h-row-large" : "fr:h-photo",
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
