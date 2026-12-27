"use client";

import {
  CLEAR_SEARCH,
  EMPTY_PLACES,
  nothingMatchesLine,
  type EmptyPlaceName,
} from "@repo/validation";
import { useTakeMainAction } from "@repo/hooks/main-action";
import type { ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { EmptyArt } from "./empty-art";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * An empty place (#9088): its own picture with the missing piece outlined in
 * gold, one line, and the button that adds the first one. What each place
 * shows is `EMPTY_PLACES`, shared with the phone's twin
 * (`apps/mobile/frapp/ui/empty-place.tsx`).
 *
 * Pass `onAdd` only for someone who can add it: without it there is no button
 * and no + in the picture. The picture is a second way to press the button,
 * for the pointer alone. While a page shows one with a button, its header's
 * main action steps aside (`main-action.ts`).
 *
 * What went wrong, is gone, or isn't this person's stays an `EmptyLine`.
 */
export function EmptyPlace({
  place,
  line,
  onAdd,
  unmet,
  opens,
  also,
  className,
}: {
  place: EmptyPlaceName;
  /** In place of the place's own line: a search's, which names what was typed. */
  line?: string;
  onAdd?: () => void;
  /** Why it can't be added right now, as `Button` takes it. */
  unmet?: string | null;
  /**
   * For a button that opens something beside it (a popover's trigger): wraps
   * it, and answers its press. `onAdd` is then the picture's press alone.
   */
  opens?: (button: ReactNode) => ReactNode;
  /** What stands beside the button: a second way in, or the way back. */
  also?: ReactNode;
  className?: string;
}) {
  const shown = EMPTY_PLACES[place];
  const add = "add" in shown ? shown.add : undefined;
  const row = "row" in shown;
  const adds = add !== undefined && onAdd !== undefined;
  useTakeMainAction(adds && !row);

  const art = (
    <EmptyArt
      name={shown.art}
      plus={adds}
      className={row ? "fr:w-empty-art-row" : "fr:w-empty-art"}
    />
  );
  const picture =
    adds && !unmet ? (
      // The button beside it says the same to a keyboard and a screen reader.
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onAdd()}
        {...pressAttributes("Empty place picture")}
        className="fr:block fr:max-w-full fr:shrink-0 fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0"
      >
        {art}
      </button>
    ) : (
      art
    );
  const button = adds ? (
    <Button
      variant={row ? "quiet" : "main"}
      size={row ? "small" : "base"}
      track={add}
      unmet={unmet}
      onClick={opens ? undefined : () => onAdd()}
    >
      <Symbol name="plus" size="small" />
      {add}
    </Button>
  ) : null;
  const words = line ?? shown.line;

  if (row) {
    return (
      <div
        className={cn(
          "fr:flex fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2 fr:px-control-inset fr:py-2",
          className,
        )}
      >
        {picture}
        {/* A narrow pane puts the button under the words, never over them. */}
        <p className="fr:m-0 fr:min-w-empty-line fr:flex-1 fr:text-body fr:text-text">
          {words}
        </p>
        {button || also ? (
          <div className="fr:ms-auto fr:flex fr:items-center fr:gap-2">
            {button}
            {also}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "fr:flex fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-4 fr:px-control-inset fr:py-8 fr:text-center",
        className,
      )}
    >
      {picture}
      <p className="fr:m-0 fr:max-w-full fr:text-heading fr:wrap-anywhere">
        {words}
      </p>
      {button || also ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
          {opens ? opens(button) : button}
          {also}
        </div>
      ) : null}
    </div>
  );
}

/** A page's search that found nothing: what was typed, and the way back. */
export function NothingFound({
  query,
  line = nothingMatchesLine(query),
  label = CLEAR_SEARCH,
  onClear,
  also,
}: {
  query: string;
  /** In place of naming the query, for a list a filter may have emptied. */
  line?: string;
  /** The way back's words, where it clears more than the search. */
  label?: string;
  /** The way back. Left out where the page's own controls are it. */
  onClear?: () => void;
  also?: ReactNode;
}) {
  return (
    <EmptyPlace
      place="search"
      line={line}
      also={
        <>
          {onClear ? (
            <Button track="Nothing found: way back" onClick={onClear}>
              {label}
            </Button>
          ) : null}
          {also}
        </>
      }
    />
  );
}
