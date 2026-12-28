"use client";

import {
  useEffect,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import {
  GIF_TABS,
  type GifList,
  useGifPicker,
} from "@repo/hooks/use-gif-picker";
import type { GifResult } from "@repo/hooks/use-gifs";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { SearchField } from "@repo/ui/web/field";
import { GifGrid, GifPlaces } from "@repo/ui/web/gif-grid";
import { Popover } from "@repo/ui/web/popover";
import { Tabs } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { errorToast } from "@repo/ui/web/toast";
import { MoreSentinel } from "../ui/more-sentinel";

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

function GifPanel({
  provider,
  onPick,
}: {
  provider: string;
  onPick: (gif: GifResult) => void;
}) {
  const { tab, setTab, query, setQuery, list, star, ...drawn } = useGifPicker(
    (line) => errorToast({ line }),
  );
  const { shows } = list;
  const results = (
    <GifScroller key={tab} list={list}>
      {shows.kind === "failed" ? (
        <ErrorCard title={shows.title} onRetry={shows.retry} />
      ) : shows.kind === "loading" ? (
        <GifPlaces />
      ) : shows.kind === "none" ? (
        <EmptyLine line={shows.line} />
      ) : (
        <GifGrid
          gifs={shows.gifs}
          waiting={shows.waiting}
          autoplay={drawn.autoplay}
          isStarred={drawn.isStarred}
          onStar={star}
          onPick={onPick}
        />
      )}
    </GifScroller>
  );
  const field = GIF_PICKER_WORDS.field(provider);
  return (
    <div className="fr:flex fr:flex-col fr:px-3 fr:pt-3">
      <Tabs
        label={GIF_PICKER_WORDS.label}
        value={tab}
        onChange={setTab}
        tabs={GIF_TABS.map((of) => ({
          ...of,
          content:
            of.value === "search" ? (
              <div className="fr:flex fr:flex-col fr:gap-2">
                <SearchField
                  value={query}
                  onChange={setQuery}
                  label={field}
                  placeholder={field}
                  size="base"
                  autoFocus
                />
                {results}
              </div>
            ) : (
              results
            ),
        }))}
      />
    </div>
  );
}

/**
 * The list's box, at the emoji list's height so the two panels match, and
 * the next page as its foot comes near. A page that failed waits for the
 * button there.
 */
function GifScroller({
  list: { busy, startsOver, more },
  children,
}: {
  list: GifList;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  // A new search starts at the top.
  useEffect(() => {
    viewport.current?.scrollTo?.({ top: 0 });
  }, [startsOver]);
  return (
    <div
      ref={viewport}
      aria-busy={busy || undefined}
      className="fr:-mx-3 fr:h-picker-list fr:overflow-y-auto fr:px-3 fr:pb-3"
    >
      {children}
      {more?.failed ? (
        <div className="fr:flex fr:justify-center fr:pt-2">
          <Button
            label={GIF_PICKER_WORDS.moreFailed}
            variant="quiet"
            size="small"
            onClick={more.load}
          />
        </div>
      ) : more && !more.loading ? (
        <MoreSentinel onReach={more.load} withinRef={viewport} />
      ) : null}
    </div>
  );
}
