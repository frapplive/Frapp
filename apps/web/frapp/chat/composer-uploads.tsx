"use client";

import { formatTimer } from "@repo/formatting";
import { COMPOSER_WORDS } from "@repo/validation";
import { composerAnatomy } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { COMPOSER_GLYPH } from "../ui/composer-glyphs";
import { FOCUS_CLASS, REACH_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import { S } from "../ui/symbol";
import type { StagedFile } from "./staged-files";

const RemoveGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.remove];

/**
 * What a tile draws: a photo or file staged in a chat's composer, or a
 * photo on Ask's field (#8327), which goes up the same way. `attachment` is
 * set once it is in; `failed` marks one that didn't go up, which stays grey
 * with no ring until its X takes it off, or with the retry symbol in the
 * ring's place where `onRetry` is given (the chat composer, #8544).
 */
export type UploadTileFile = Pick<
  StagedFile,
  "key" | "filename" | "previewUrl" | "progress" | "seconds"
> & { attachment: unknown; failed?: boolean };

/** What comes first in the row under a waiting picture. */
export type UnderPictures = "plus" | "words";

/**
 * The room round the pictures waiting in the box: the corner's remove stands
 * half outside its picture, and the first one starts level with the words.
 * Photos, files and a GIF (`WaitingGif`) share it.
 */
export const pictureRowClass = (under: UnderPictures): string =>
  cn(
    "fr:pt-1.5 fr:pr-1.5",
    // From the box's inset to where the words start.
    under === "plus" && "fr:pl-3.5",
  );

/**
 * The photos and files waiting for the next send, inside the composer's box
 * over the words (#8179; Paul, 2026-12-17, after ChatGPT's, Gemini's and
 * X's composers), the phone's `ComposerUploads` on web. Each is a square
 * with its own remove on the corner. While it goes up it is grey, under the
 * scrim, with a ring in its middle that fills with what has gone up; once
 * it is in, the scrim and ring fade and it is at full brightness. Send
 * stays grey until every one is in (the shared composer model).
 */
export function ComposerUploads({
  files,
  onRemove,
  onRetry,
  under,
}: {
  files: readonly UploadTileFile[];
  onRemove: (key: string) => void;
  /** Tries one that didn't upload again: a click on its retry symbol. */
  onRetry?: (key: string) => void;
  under: UnderPictures;
}) {
  return (
    <ul
      data-part="uploads"
      className={cn(
        "fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-composer-upload-gap fr:p-0",
        pictureRowClass(under),
      )}
    >
      {files.map((file) => (
        <UploadTile
          key={file.key}
          file={file}
          onRemove={() => onRemove(file.key)}
          onRetry={onRetry ? () => onRetry(file.key) : undefined}
        />
      ))}
    </ul>
  );
}

/** One waiting photo or file: the photo itself, or a file's symbol and name. */
function UploadTile({
  file,
  onRemove,
  onRetry,
}: {
  file: UploadTileFile;
  onRemove: () => void;
  onRetry?: () => void;
}) {
  const waiting = !file.attachment;
  const uploading = waiting && !file.failed;
  const percent = Math.round(file.progress * 100);
  const length = file.seconds != null ? formatTimer(file.seconds) : null;
  return (
    <li
      aria-busy={uploading || undefined}
      className="fr:relative fr:size-composer-upload-tile fr:shrink-0"
    >
      <span className="fr:relative fr:block fr:size-full fr:overflow-hidden fr:rounded-tile fr:border fr:border-line-strong fr:bg-fill-active">
        {file.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the picked file, which Next's image optimiser can't load.
          <img
            src={file.previewUrl}
            alt={
              uploading
                ? COMPOSER_WORDS.uploading(file.filename)
                : file.filename
            }
            className="fr:block fr:size-full fr:object-cover"
          />
        ) : (
          <span className="fr:flex fr:size-full fr:flex-col fr:items-center fr:justify-center fr:gap-1 fr:px-1.5 fr:text-small fr:text-text-muted">
            <S.attachment
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0"
            />
            <span className="fr:w-full fr:truncate fr:text-center">
              {uploading
                ? COMPOSER_WORDS.uploading(file.filename)
                : file.filename}
            </span>
          </span>
        )}
        {/* Grey until it is in: the scrim over it and the ring in its
            middle, fading as it lands. */}
        <span
          aria-hidden={(!uploading && !(file.failed && onRetry)) || undefined}
          className={cn(
            "fr:absolute fr:inset-0 fr:grid fr:place-items-center fr:bg-scrim fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none",
            waiting
              ? "fr:opacity-shown"
              : "fr:pointer-events-none fr:opacity-hidden",
          )}
        >
          {uploading ? (
            <UploadRing progress={file.progress} percent={percent} />
          ) : file.failed && onRetry ? (
            <button
              type="button"
              aria-label={COMPOSER_WORDS.uploadFailed(file.filename)}
              data-part="upload-retry"
              onClick={onRetry}
              className={cn(
                "fr:grid fr:size-full fr:cursor-pointer fr:place-items-center fr:border-0 fr:bg-transparent fr:p-0 fr:text-bad",
                FOCUS_CLASS,
              )}
            >
              <S.retry aria-hidden="true" className="fr:size-icon" />
            </button>
          ) : null}
        </span>
        {length ? (
          <span
            aria-hidden="true"
            className="fr:absolute fr:right-1.5 fr:bottom-1.5 fr:rounded-chip fr:bg-float fr:px-1.5 fr:text-small fr:text-text fr:tabular-nums"
          >
            {length}
          </span>
        ) : null}
      </span>
      <PictureRemove
        label={COMPOSER_WORDS.removeFile(file.filename)}
        track="composer-uploads: remove"
        onClick={onRemove}
      />
    </li>
  );
}

/** The remove on the corner of a picture waiting in the box: a photo, a file, a GIF. */
export function PictureRemove({
  label,
  track,
  disabled = false,
  onClick,
}: {
  label: string;
  /** Its recorded name (`press-name.ts`): the label names the picture. */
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
      className={cn(
        "fr:absolute fr:-top-1.5 fr:-right-1.5 fr:grid fr:size-icon fr:cursor-pointer fr:place-items-center fr:rounded-button fr:border fr:border-line-strong fr:bg-float fr:p-0 fr:text-text fr:hover:bg-fill-active fr:aria-disabled:cursor-default",
        // Answers a finger across 44 (#8085); it stays absolute, since
        // the reach's `relative` is written under `:where()`.
        REACH_CLASS,
        FOCUS_CLASS,
      )}
    >
      <RemoveGlyph aria-hidden="true" className="fr:size-icon-small" />
    </button>
  );
}

const RING = composerAnatomy.uploadRing;
const LINE = composerAnatomy.uploadRingLine;
const R = (RING - LINE) / 2;
const AROUND = 2 * Math.PI * R;

/**
 * The ring over a file going up: a faint track and the share sent drawn
 * round it from the top, clockwise. The phone's `UploadRing` draws the same.
 */
function UploadRing({
  progress,
  percent,
}: {
  progress: number;
  percent: number;
}) {
  const shown = Math.min(
    1,
    Math.max(composerAnatomy.uploadRingLeast, progress),
  );
  return (
    <svg
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={COMPOSER_WORDS.uploadProgress}
      width={RING}
      height={RING}
      viewBox={`0 0 ${RING} ${RING}`}
      data-part="upload-ring"
    >
      <circle
        cx={RING / 2}
        cy={RING / 2}
        r={R}
        fill="none"
        strokeWidth={LINE}
        className="fr:stroke-text-off"
      />
      <circle
        cx={RING / 2}
        cy={RING / 2}
        r={R}
        fill="none"
        strokeWidth={LINE}
        strokeLinecap="round"
        strokeDasharray={`${AROUND} ${AROUND}`}
        strokeDashoffset={AROUND * (1 - shown)}
        transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        className="fr:stroke-text fr:transition-all fr:duration-micro fr:motion-reduce:transition-none"
      />
    </svg>
  );
}
