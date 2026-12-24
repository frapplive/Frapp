"use client";

import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import type { RecorderBarView } from "@repo/hooks/recorder-bar-view";
import { RECORDER_LEVEL_SAMPLES } from "@repo/hooks/recorder-row";
import type { RecordingStatus } from "@repo/hooks/recorder-row-view";
import { WEB_MEETING_RECORDER_COPY } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";

/**
 * The recorder's pieces on the web (#8011), the phone's under the same names
 * (`apps/mobile/frapp/minutes/recorder-bar.tsx`, `recorder-parts.tsx`).
 */

const DOT_CLASSES = {
  live: "fr:bg-bad fr:animate-breathe fr:motion-reduce:animate-none",
  paused: "fr:bg-text-muted",
  kept: "fr:bg-warn",
} as const;

/** Recording: a red dot that breathes; paused: grey; still to be sent: amber. */
export function LiveDot({
  tone,
  label,
}: {
  tone: keyof typeof DOT_CLASSES;
  /** Said by a screen reader, where nothing beside it says the same. */
  label?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("fr:size-live-dot fr:rounded-full", DOT_CLASSES[tone])}
    />
  );
}

/** Half of what is read: beside the page's buttons there is room for nine. */
const LEVEL_BARS = RECORDER_LEVEL_SAMPLES / 2;
const STILL: readonly number[] = new Array<number>(RECORDER_LEVEL_SAMPLES).fill(
  0,
);

/**
 * The line that shows sound is coming in: the last seconds' loudness as
 * bars that rise with a voice; still and faint while nothing is recorded, so
 * the capsule keeps its shape.
 */
function Level({
  samples,
  bars,
}: {
  /** What was read, newest last, or null while nothing is. */
  samples: readonly number[] | null;
  bars: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="fr:flex fr:h-5 fr:shrink-0 fr:items-center fr:gap-0.5"
    >
      {(samples ?? STILL).slice(-bars).map((level, index) => {
        const percent = Math.round(level * 100);
        return (
          <span
            key={index}
            style={{ height: `${percent}%` }}
            className={cn(
              "fr:min-h-1 fr:w-1 fr:rounded-full",
              samples ? "fr:bg-text" : "fr:bg-text-faint",
            )}
          />
        );
      })}
    </span>
  );
}

/**
 * The recorder, in the top bar of the page of the meeting this window is
 * recording (the board drawn 2026-12-15, "The recorder sits in the top bar;
 * everything else stays where it was"): one grey capsule holding the live
 * dot, the clock, the room's level and Pause; paused, Resume and End
 * meeting. What it holds is `recorderBarView`'s kind, as on the phone: grey
 * from the press on Record until the microphone opens, and edged in the
 * warning colour, saying which, when nothing is being recorded and the
 * officer didn't ask for that.
 *
 * `row` draws it as wide as the pane, under the top bar, where the top bar
 * has no room beside the page's own buttons (an event beside Calendar, a
 * narrow window).
 */
export function RecorderCapsule({
  view,
  levels,
  row,
  onPause,
  onResume,
  onEnd,
}: {
  view: Exclude<RecorderBarView, { kind: "mic_off" }>;
  /** The room's last readings (`useRecorderLevels`). */
  levels: readonly number[] | null;
  row: boolean;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
}) {
  const live = view.kind === "recording";
  const waits = view.kind === "starting";
  const running = live || waits;
  return (
    <Capsule
      row={row}
      warn={view.kind === "taken" || view.kind === "stalled"}
      // Resume is where Pause was, at the end, so a second press in the same
      // place never ends the meeting. They are one button whose word and
      // symbol change, so the keyboard's place stays on it.
      controls={
        <>
          {running ? null : (
            <Button size="small" variant="main" onClick={onEnd}>
              {RECORDING_SCREEN_WORDS.endMeeting}
            </Button>
          )}
          {view.kind === "stalled" ? null : (
            <IconButton
              size="small"
              surface="filled"
              label={
                running
                  ? RECORDING_SCREEN_WORDS.pause
                  : RECORDING_SCREEN_WORDS.resume
              }
              // Grey in its place until the microphone is open.
              aria-disabled={waits}
              onClick={waits ? undefined : live ? onPause : onResume}
            >
              {running ? (
                <S.pause aria-hidden="true" />
              ) : (
                <S.play aria-hidden="true" />
              )}
            </IconButton>
          )}
        </>
      }
    >
      {view.kind === "taken" ? (
        <Trouble>{RECORDING_SCREEN_WORDS.micInUse}</Trouble>
      ) : view.kind === "stalled" ? (
        <Trouble>{RECORDING_SCREEN_WORDS.micNotStarted}</Trouble>
      ) : (
        <LiveDot
          tone={live ? "live" : "paused"}
          label={
            live
              ? RECORDING_SCREEN_WORDS.recording
              : waits
                ? WEB_MEETING_RECORDER_COPY.checking
                : RECORDING_SCREEN_WORDS.paused
          }
        />
      )}
      {view.kind === "stalled" ? null : <Clock>{view.clock}</Clock>}
      {running ? (
        <Level
          samples={live ? levels : null}
          bars={row ? RECORDER_LEVEL_SAMPLES : LEVEL_BARS}
        />
      ) : null}
    </Capsule>
  );
}

/**
 * Keeps the keyboard's place while the recorder comes and goes: the notice's
 * Record, End meeting and Undo each leave the page as they are pressed, and
 * the focus would fall to the top of the window. It lands on the recorder as
 * a whole, not on Pause, so a stray Space pauses nothing; and on the page it
 * was in once the recorder goes.
 */
function useKeepsPlace(): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const drawn = box.current;
    const page = drawn?.closest<HTMLElement>("section");
    // After the notice has gone, and given back a focus it had nowhere for.
    const frame = requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body) drawn?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (!page || !drawn?.contains(document.activeElement)) return;
      page.tabIndex = -1;
      page.focus({ preventScroll: true });
    };
  }, []);
  return box;
}

function Capsule({
  row,
  warn = false,
  controls,
  children,
}: {
  row: boolean;
  warn?: boolean;
  /** At its end, flush in its corner. */
  controls: ReactNode;
  children: ReactNode;
}) {
  const box = useKeepsPlace();
  return (
    <div
      ref={box}
      role="group"
      tabIndex={-1}
      aria-label={RECORDING_SCREEN_WORDS.recording}
      className={cn(
        "fr:flex fr:h-control fr:outline-none fr:items-center fr:gap-2.5 fr:rounded-full fr:border fr:pr-px fr:pl-3.5",
        row ? "fr:w-full" : "fr:shrink-0",
        warn
          ? "fr:border-warn-edge fr:bg-warn-wash"
          : "fr:border-transparent fr:bg-fill-control",
      )}
    >
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-2.5">
        {children}
      </div>
      <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-1.5">
        {controls}
      </div>
    </div>
  );
}

function Clock({ children }: { children: string }) {
  return (
    <span
      role="timer"
      className="fr:text-label fr:font-semibold fr:text-text fr:tabular-nums"
    >
      {children}
    </span>
  );
}

/** What is wrong, read out when it appears. */
function Trouble({ children }: { children: string }) {
  return (
    <span
      role="status"
      className="fr:flex fr:min-w-0 fr:items-center fr:gap-1.5 fr:text-label fr:font-semibold fr:text-warn"
    >
      <S.problem
        aria-hidden="true"
        className="fr:size-icon-small fr:shrink-0"
      />
      <span className="fr:min-w-0 fr:truncate">{children}</span>
    </span>
  );
}

/**
 * The recording notice (`spec/behavior/meetings.md` § Recording notice),
 * the phone's short one: one question, the one thing recording does to
 * everyone else, Not now and Record. It opens at the press on Record; its
 * own Record is grey until the meeting can be recorded (`start`).
 */
export function RecordAsk({
  open,
  onClose,
  start,
}: {
  open: boolean;
  onClose: () => void;
  start: (() => void) | null;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={RECORDING_SCREEN_WORDS.askTitle}
      line={RECORDING_SCREEN_WORDS.askLine}
      actions={
        <>
          <Button onClick={onClose}>{RECORDING_SCREEN_WORDS.notNow}</Button>
          <Button
            variant="main"
            pending={!start}
            onClick={() => {
              if (!start) return;
              onClose();
              start();
            }}
          >
            <S.mic aria-hidden="true" className="fr:size-icon-small" />
            {RECORDING_SCREEN_WORDS.record}
          </Button>
        </>
      }
    />
  );
}

const STATUS_ICONS = {
  sending: S.upload,
  drafting: S.minutes,
  offline: S.offline,
} as const satisfies Record<RecordingStatus["kind"], unknown>;

/**
 * Where a stopped recording stands, as one row (#8045): "Sending recording
 * 52%", then "Drafting minutes" and that a notification comes when they are
 * ready. The page's own row for minutes being drafted is this one too.
 */
export function StatusRow({
  label,
  status,
}: {
  /** The row's name, for a screen reader. */
  label: string;
  status: RecordingStatus;
}) {
  const words = WEB_MEETING_RECORDER_COPY.status;
  const Icon = STATUS_ICONS[status.kind];
  return (
    <section
      aria-label={label}
      className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2"
    >
      <Icon
        aria-hidden="true"
        className="fr:size-icon fr:shrink-0 fr:text-text-muted"
      />
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text fr:tabular-nums">
          {status.kind === "sending"
            ? words.sending(status.percent)
            : words[status.kind]}
        </p>
        {status.kind === "drafting" ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {words.draftingNote}
          </p>
        ) : null}
      </div>
      {/* Said when the step changes, not at every percent of the send. */}
      <span role="status" className="fr:sr-only">
        {status.kind === "sending"
          ? words.sending(null)
          : status.kind === "drafting"
            ? `${words.drafting}. ${words.draftingNote}`
            : words.offline}
      </span>
    </section>
  );
}
