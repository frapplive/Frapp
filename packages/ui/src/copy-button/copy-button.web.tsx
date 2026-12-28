"use client";

import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { useRef, useState } from "react";
import { Button } from "../button/button.web";
import { useCopying } from "../copy/copy.web";
import { IconButton } from "../icon-button/icon-button.web";
import { errorToast } from "../toast/toast.web";
import {
  type CopyButtonProps,
  copyWordsPicks,
  type CopyWordsButtonProps,
} from "./copy-button.model";

/**
 * Copies one value beside where it shows, such as a member's email or phone
 * number (Paul, 2026-12-03). The copy symbol turns into a check for two
 * seconds and a screen reader hears "Copied"; a clipboard that refuses says so
 * in a toast with how to do it by hand. An icon says Copy, so it carries no
 * word.
 */
export function CopyButton({
  value,
  label,
  word,
  track = word ?? label,
  failed,
  symbol = "copy",
  size = "small",
  surface,
}: CopyButtonProps & {
  /** The word on hover, when `label` names its thing too (`IconButton`). */
  word?: string;
}) {
  const copying = useCopying();
  const copied = copying.shownFor("value") === "copied";
  const copy = () => {
    void copying
      .copy("value", () => value, track)
      .then((took) => {
        if (!took) errorToast({ line: failed, track: "copy-button: failed" });
      });
  };
  return (
    <>
      <IconButton
        size={size}
        surface={surface}
        label={copied ? COPY_STATE_WORDS.copied : label}
        word={copied ? undefined : word}
        track={track}
        symbol={copied ? "check" : symbol}
        onClick={copy}
      />
      <span role="status" className="fr:sr-only">
        {copied ? COPY_STATE_WORDS.copied : ""}
      </span>
    </>
  );
}

/**
 * A copy button with words ("Copy the link"), for a thing whose words a row
 * already carries. The button itself says how its press went: Copied with a
 * check for two seconds, or Couldn't copy in red until it is pressed again
 * (#8554). It keeps the width of its own words while it says so, so nothing
 * beside it moves.
 */
export function CopyWordsButton({
  onCopy,
  size = "small",
  ...said
}: CopyWordsButtonProps) {
  const { shown } = said;
  const [width, setWidth] = useState<number>();
  const place = useRef<HTMLSpanElement>(null);
  return (
    <>
      <span
        ref={place}
        className="fr:inline-flex"
        style={{ minWidth: shown ? width : undefined }}
      >
        <Button
          {...copyWordsPicks(said)}
          size={size}
          wide={shown !== null}
          onClick={() => {
            if (!shown) setWidth(place.current?.offsetWidth);
            onCopy();
          }}
        />
      </span>
      <span role="status" className="fr:sr-only">
        {shown ? COPY_STATE_WORDS[shown] : ""}
      </span>
    </>
  );
}
