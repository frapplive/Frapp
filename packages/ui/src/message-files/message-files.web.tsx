"use client";

import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { MESSAGE_WORDS } from "@repo/validation";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { PictureMark } from "../picture-mark/picture-mark.web";
import { PlayMark } from "../play-mark/play-mark.web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { MessageFilesLook } from "./message-files.look";
import {
  MESSAGE_FILE_PRESS,
  allPicks,
  gifPicks,
  type MessageFileProps,
  type MessageGifProps,
  type MessagePhotoProps,
  type OwnSide,
  photoSays,
  wholeShape,
} from "./message-files.model";

export { wholeBox } from "./message-files.model";

const uiClass = webLook<MessageFilesLook>("message-files");
/** What lies over a photo (its play mark, its length) is placed by it. */
const PRESS_CLASS = `fr:relative fr:cursor-pointer ${FOCUS_CLASS}`;
const sideOf = (own: boolean) => (own ? "own" : undefined);
/** A mark the photo viewer finds a picture by (`data-…`). */
type Marks = Record<`data-${string}`, string>;

/** Everything that came with a message, under its words. */
export function MessageFiles({
  sending = false,
  children,
}: {
  /** Still on its way. */
  sending?: boolean;
  children: ReactNode;
}) {
  return <div className={uiClass("all", allPicks(sending))}>{children}</div>;
}

/** Its photos and videos, side by side and wrapping. */
export function MessagePhotos({
  own = false,
  children,
}: OwnSide & { children: ReactNode }) {
  return (
    <div className={uiClass("photos", { side: sideOf(own) })}>{children}</div>
  );
}

/**
 * One photo or video (R6Chat): a square among several, or whole when it is
 * the only one. A video is its first frame with a play mark and its length,
 * as WhatsApp and iMessage draw one.
 */
export function MessagePhoto({
  whole,
  video = false,
  length,
  name,
  marks,
  onOpen,
  children,
}: MessagePhotoProps & {
  name?: string;
  marks?: Marks;
  /** Without it, it only holds its place. */
  onOpen?: () => void;
}) {
  const of = whole ? "whole" : "square";
  const style = whole ? wholeShape(whole) : undefined;
  if (!onOpen) {
    return <span className={uiClass("photo", { of })} style={style} />;
  }
  return (
    <button
      {...pressAttributes(MESSAGE_FILE_PRESS[video ? "video" : "photo"])}
      type="button"
      onClick={onOpen}
      {...marks}
      aria-label={photoSays(name ?? "", { video, length })}
      className={uiClass("photo", { of }, PRESS_CLASS)}
      style={style}
    >
      {children}
      {video ? <PlayMark /> : null}
      {length ? <PictureMark says="length" words={length} /> : null}
    </button>
  );
}

/**
 * A message's GIF, at its own shape so the list doesn't jump as it loads. It
 * plays on sight unless the member holds GIFs still: then `on` plays it while
 * the pointer is over it, and a click does what a tap does on the phone.
 */
export function MessageGif({
  edges,
  title,
  still,
  playing,
  own = false,
  sending = false,
  on,
  onToggle,
  children,
}: MessageGifProps &
  OwnSide & {
    on?: ComponentPropsWithoutRef<"button">;
    onToggle?: () => void;
  }) {
  const picks = gifPicks(own, sending);
  const style = wholeShape(edges);
  if (!still) {
    return (
      <div className={uiClass("photo", picks)} style={style}>
        {children}
      </div>
    );
  }
  return (
    <button
      {...pressAttributes(MESSAGE_FILE_PRESS.gif)}
      type="button"
      aria-label={MESSAGE_WORDS.gif(title)}
      aria-description={MESSAGE_WORDS.gifStillHint}
      onClick={onToggle}
      className={uiClass("photo", picks, PRESS_CLASS)}
      style={style}
      {...on}
    >
      {children}
      {playing ? null : (
        <PictureMark says="kind" words={MESSAGE_WORDS.gifBadge} />
      )}
    </button>
  );
}

/**
 * A file: its name and size. A press opens it (`onOpen`), or downloads it
 * from `href`.
 */
export function MessageFile({
  name,
  size,
  own = false,
  marks,
  href,
  onOpen,
}: MessageFileProps &
  OwnSide & { marks?: Marks; href?: string; onOpen?: () => void }) {
  const side = sideOf(own);
  if (!name) {
    return (
      <div className={uiClass("file", { side }, "fr:max-w-pane-narrow")} />
    );
  }
  const className = uiClass(
    "file",
    { side, hover: "fill", press: "fill" },
    `fr:max-w-pane-narrow fr:cursor-pointer fr:text-left fr:no-underline ${FOCUS_CLASS}`,
  );
  const says = (
    <>
      <Symbol name="attachment" size="small" className="fr:text-text-muted" />
      <span className={uiClass("name", {}, "fr:flex-1 fr:truncate")}>
        {name}
      </span>
      {size ? <span className={uiClass("size")}>{size}</span> : null}
    </>
  );
  if (onOpen) {
    return (
      <button
        {...pressAttributes(MESSAGE_FILE_PRESS.open)}
        {...marks}
        type="button"
        onClick={onOpen}
        className={className}
      >
        {says}
      </button>
    );
  }
  return (
    <a
      {...pressAttributes(MESSAGE_FILE_PRESS.download)}
      {...marks}
      href={href}
      target="_blank"
      rel="noreferrer"
      download={name}
      className={className}
    >
      {says}
    </a>
  );
}

/** They couldn't be read. */
export function FilesFailed({
  count,
  own = false,
}: OwnSide & { count: number }) {
  return (
    <p className={uiClass("failed", { side: sideOf(own) })}>
      {MESSAGE_WORDS.filesFailed(count)}
    </p>
  );
}
