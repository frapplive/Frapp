"use client";

import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_WORDS, MESSAGE_WORDS } from "@repo/validation";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import {
  FOCUS_CLASS,
  FOCUS_INSIDE_CLASS,
  REACH_CLASS,
} from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { LandingRing, useLanding } from "../landing/landing.web";
import { webLook } from "../look/web";
import { PictureMark } from "../picture-mark/picture-mark.web";
import { pressAttributes } from "../press-name/press-name.web";
import { ProgressRing } from "../progress/progress.web";
import { Symbol } from "../symbol/symbol.web";
import type { WaitingPictureLook } from "./waiting-picture.look";
import {
  RING,
  uploadDrawn,
  type UploadTilesProps,
  waitingGifDrawn,
  type WaitingGifProps,
  type WaitingUpload,
} from "./waiting-picture.model";

const uiClass = webLook<WaitingPictureLook>("waiting-picture");

const PICTURE_CLASS = "fr:block fr:size-full fr:object-cover";
const COVER_CLASS =
  "fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none";
const COVERED_CLASS = `${COVER_CLASS} fr:opacity-shown`;
const UNCOVERED_CLASS = `${COVER_CLASS} fr:pointer-events-none fr:opacity-hidden`;
const RETRY_CLASS = `fr:grid fr:size-full fr:cursor-pointer fr:place-items-center fr:text-bad ${FOCUS_INSIDE_CLASS}`;
// Answers a finger across 44 (#8085). Placed here as well as in the look: the
// reach's `relative` would win over the look's.
const REMOVE_CLASS = `fr:absolute fr:-top-1.5 fr:-right-1.5 fr:cursor-pointer fr:text-text fr:aria-disabled:cursor-default ${REACH_CLASS} ${FOCUS_CLASS}`;

/**
 * The photos and files waiting for the next send, inside the message box over
 * the words (#8179; Paul, 2026-12-17, after ChatGPT's, Gemini's and X's
 * boxes). While one goes up it is grey, with a ring in its middle that fills
 * with what has gone up; once it is in, both fade. Send stays grey until
 * every one is in (the shared composer model).
 */
export function UploadTiles({ uploads, onRemove, onRetry }: UploadTilesProps) {
  return (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-2 fr:p-0">
      {uploads.map((upload) => (
        <UploadTile
          key={upload.key}
          upload={upload}
          onRemove={() => onRemove(upload.key)}
          onRetry={onRetry && (() => onRetry(upload.key))}
        />
      ))}
    </ul>
  );
}

function UploadTile({
  upload,
  onRemove,
  onRetry,
}: {
  upload: WaitingUpload;
  onRemove: () => void;
  onRetry?: () => void;
}) {
  const drawn = uploadDrawn(upload, onRetry !== undefined);
  const coverClass = drawn.covered ? COVERED_CLASS : UNCOVERED_CLASS;
  return (
    <li
      aria-busy={drawn.going || undefined}
      className={uiClass("place", { of: "square" }, "fr:relative")}
    >
      <span className={uiClass("frame", { of: "square" }, "fr:relative")}>
        {upload.picture ? (
          <img
            src={upload.picture}
            alt={drawn.says}
            className={PICTURE_CLASS}
          />
        ) : (
          <span className={uiClass("file")}>
            <Symbol
              name="attachment"
              size="small"
              className="fr:text-text-muted"
            />
            <span className={uiClass("fileName", {}, "fr:truncate")}>
              {drawn.says}
            </span>
          </span>
        )}
        <span
          aria-hidden={(!drawn.going && !drawn.retry) || undefined}
          className={uiClass("cover", {}, coverClass)}
        >
          {drawn.going ? (
            <span
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={drawn.percent}
              aria-label={COMPOSER_WORDS.uploadProgress}
            >
              <ProgressRing share={drawn.share} {...RING} />
            </span>
          ) : drawn.retry ? (
            <button
              type="button"
              aria-label={drawn.retrySays}
              onClick={onRetry}
              className={RETRY_CLASS}
            >
              <Symbol name="retry" size="regular" />
            </button>
          ) : null}
        </span>
        {upload.length ? (
          <PictureMark says="length" words={upload.length} />
        ) : null}
      </span>
      <PictureRemove
        label={drawn.removeSays}
        track="composer-uploads: remove"
        onClick={onRemove}
      />
    </li>
  );
}

/** The remove on a waiting picture's corner. */
function PictureRemove({
  label,
  track,
  disabled = false,
  onClick,
}: {
  label: string;
  /** Its recorded name (`press-name`): the label names the picture. */
  track: string;
  /** While it is on its way with Send: a press does nothing. */
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      {...pressAttributes(track)}
      type="button"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={uiClass(
        "remove",
        { hover: disabled ? undefined : "fill", press: "down" },
        REMOVE_CLASS,
      )}
    >
      <Symbol name={composerAnatomy.glyph.remove} size="small" />
    </button>
  );
}

/**
 * The GIF waiting inside the message box until Send (#8565; Paul,
 * 2026-12-21). It waits as a photo does: the whole picture at its own shape,
 * in the same hairline and with the same remove. A press on it picks another
 * in its place. `children` is the picture, playing or held still.
 */
export function WaitingGif({
  card,
  picture,
  popKey,
  picking,
  sending,
  still,
  onChange,
  onRemove,
  children,
  ...played
}: WaitingGifProps & {
  /** The GIF picker is open. */
  picking: boolean;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"button">, "onChange">) {
  const { body, ring } = useLanding({ card, popKey });
  const { size, changeSays, removeSays } = waitingGifDrawn({ card, picture });
  const fixed = sending || !onChange;
  return (
    <div
      ref={body}
      aria-busy={sending || undefined}
      className={uiClass(
        "place",
        { of: "whole", now: sending ? "sending" : undefined },
        "fr:relative fr:w-fit fr:origin-bottom-left",
      )}
    >
      <LandingRing ringRef={ring} around="tile" />
      <HoverWord word={fixed ? null : changeSays} side="top" steady>
        <button
          {...pressAttributes("composer-gif: change")}
          type="button"
          aria-label={changeSays}
          aria-description={picture.title || undefined}
          aria-haspopup="dialog"
          aria-expanded={picking}
          aria-disabled={fixed || undefined}
          onClick={fixed ? undefined : onChange}
          className={uiClass(
            "frame",
            { of: "whole" },
            `fr:relative fr:cursor-pointer fr:p-0 fr:aria-disabled:cursor-default ${FOCUS_CLASS}`,
          )}
          style={size}
          {...played}
        >
          {children}
          {still ? (
            <PictureMark says="kind" words={MESSAGE_WORDS.gifBadge} />
          ) : null}
        </button>
      </HoverWord>
      <PictureRemove
        label={removeSays}
        track="composer-gif: remove"
        disabled={sending}
        onClick={onRemove}
      />
    </div>
  );
}
