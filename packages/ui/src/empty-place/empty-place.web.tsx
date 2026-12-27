"use client";

import { useTakeMainAction } from "@repo/hooks/main-action";
import { CLEAR_SEARCH, nothingMatchesLine } from "@repo/validation";
import type { ReactNode } from "react";
import { Button } from "../button/button.web";
import { EmptyArt } from "../empty-art/empty-art.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { EmptyPlaceLook } from "./empty-place.look";
import {
  CLEAR_TRACK,
  emptyPlace,
  type EmptyPlaceProps,
  type NothingFoundProps,
  PICTURE_TRACK,
} from "./empty-place.model";

const uiClass = webLook<EmptyPlaceLook>("empty-place");

/**
 * An empty place (#9088): its own picture with the missing piece outlined in
 * gold, one line, and the button that adds the first one. What each place
 * shows is `EMPTY_PLACES`.
 *
 * Without `onAdd` there is no button and no + in the picture. The picture is a
 * second way to press the button, for the pointer alone. While a page shows
 * one with a button, its header's main action steps aside (`main-action.ts`).
 *
 * What went wrong, is gone, or isn't this person's stays an `EmptyLine`.
 */
export function EmptyPlace({
  opens,
  ...place
}: EmptyPlaceProps & {
  /**
   * For a button that opens something beside it (a popover's trigger): wraps
   * it, and answers its press. `onAdd` is then the picture's press alone.
   */
  opens?: (button: ReactNode) => ReactNode;
}) {
  const { onAdd, unmet, also } = place;
  const { art, line, kind, add, pressed, takesMain } = emptyPlace(place);
  useTakeMainAction(takesMain);

  const drawn = (
    <span
      className={
        kind
          ? "fr:block fr:w-empty-art-row fr:max-w-full"
          : "fr:block fr:w-empty-art fr:max-w-full"
      }
    >
      <EmptyArt name={art} plus={add !== null} />
    </span>
  );
  const button = add ? (
    <Button
      label={add}
      symbol="plus"
      variant={kind ? "quiet" : "main"}
      size={kind ? "small" : "base"}
      track={add}
      unmet={unmet}
      onClick={opens ? undefined : () => onAdd?.()}
    />
  ) : null;
  return (
    <div
      className={uiClass(
        "frame",
        { kind },
        kind
          ? "fr:px-control-inset"
          : "fr:flex-1 fr:justify-center fr:px-control-inset",
      )}
    >
      {pressed ? (
        // The button beside it says the same to a keyboard and a screen reader.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => onAdd?.()}
          {...pressAttributes(PICTURE_TRACK)}
          className="fr:block fr:max-w-full fr:shrink-0 fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0"
        >
          {drawn}
        </button>
      ) : (
        drawn
      )}
      <p className={uiClass(kind ? "line" : "title", {}, "fr:wrap-anywhere")}>
        {line}
      </p>
      {button || also ? (
        <div className={uiClass("buttons", {}, kind && "fr:ms-auto")}>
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
}: NothingFoundProps) {
  return (
    <EmptyPlace
      place="search"
      line={line}
      also={
        <>
          {onClear ? (
            <Button label={label} track={CLEAR_TRACK} onClick={onClear} />
          ) : null}
          {also}
        </>
      }
    />
  );
}
