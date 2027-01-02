import { COMPOSER_WORDS } from "@repo/validation";
import type { ReactNode } from "react";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { ProgressRing } from "../progress/progress.web";
import { Symbol } from "../symbol/symbol.web";
import type { UploadCoverLook } from "./upload-cover.look";
import {
  coverRing,
  markRing,
  percentOf,
  type UploadCoverProps,
} from "./upload-cover.model";

const uiClass = webLook<UploadCoverLook>("upload-cover");

const COVER_CLASS =
  "fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none";
const COVERED_CLASS = `${COVER_CLASS} fr:opacity-shown`;
const UNCOVERED_CLASS = `${COVER_CLASS} fr:pointer-events-none fr:opacity-hidden`;
const RETRY_CLASS = `fr:grid fr:size-full fr:cursor-pointer fr:place-items-center fr:text-bad ${FOCUS_INSIDE_CLASS}`;

/** A ring, and how far it has got for a screen reader. */
function Going({
  progress,
  children,
}: {
  progress: number;
  children: ReactNode;
}) {
  return (
    <span
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentOf(progress)}
      aria-label={COMPOSER_WORDS.uploadProgress}
    >
      {children}
    </span>
  );
}

/**
 * Lies over a picture while it goes up, grey with a ring that fills as it
 * goes, and fades once it is in. One that didn't upload has the symbol that
 * tries it again.
 */
export function UploadCover({
  shows,
  progress,
  retrySays,
  onRetry,
}: UploadCoverProps & {
  /** What its retry says to a screen reader. */
  retrySays: string;
  onRetry?: () => void;
}) {
  return (
    <span
      aria-hidden={(shows !== "ring" && shows !== "retry") || undefined}
      className={uiClass("cover", {}, shows ? COVERED_CLASS : UNCOVERED_CLASS)}
    >
      {shows === "ring" ? (
        <Going progress={progress}>
          <ProgressRing {...coverRing(progress)} />
        </Going>
      ) : shows === "retry" ? (
        <button
          type="button"
          aria-label={retrySays}
          onClick={onRetry}
          className={RETRY_CLASS}
        >
          <Symbol name="retry" size="regular" />
        </button>
      ) : null}
    </span>
  );
}

/** The same for a file with no picture, where its row has its symbol. */
export function UploadMark({ shows, progress }: UploadCoverProps) {
  if (shows === "ring") {
    return (
      <Going progress={progress}>
        <ProgressRing {...markRing(progress)} />
      </Going>
    );
  }
  const retry = shows === "retry";
  return (
    <Symbol
      name={retry ? "retry" : "attachment"}
      size="small"
      className={retry ? "fr:text-bad" : "fr:text-text-muted"}
    />
  );
}
