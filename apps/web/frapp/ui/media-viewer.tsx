"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { gesture, timing, zoom } from "@repo/theme/tokens";
import { CONTROL_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "./icon-button";
import { MoreMenu, type MenuEntry } from "./menu";
import { PlayMark } from "./play-mark";
import { FLOAT_SURFACE_CLASS } from "./popover";
import { Symbol } from "@repo/ui/web/symbol";
import { Viewer, ViewerClose } from "./viewer";

/** One photo or video a media viewer steps through. */
export type MediaItem = {
  id: string;
  /** What it draws or plays; null while its link is still coming. */
  src: string | null;
  alt: string;
  /** Its small copy, for the strip of thumbnails; a video's first frame. */
  thumb?: string;
  /** A video: it plays with the browser's own controls, and doesn't zoom. */
  video?: boolean;
};

/** A row of the viewer's "...": the photo's own actions, past its top bar. */
export type MediaAction = {
  label: string;
  icon: ReactNode;
  /**
   * Run once the viewer has closed and given the focus back, so a row that
   * moves the focus on (Reply, to the composer) has the last word.
   */
  run: () => void;
};

/**
 * How far in, and which part shows: `fx` and `fy` are where across the
 * stage the pointer is, 0 to 1, and the photo slides so that part of it is
 * there; `x` and `y` are that slide in px, worked out when it moves.
 */
type Zoom = { scale: number; fx: number; fy: number; x: number; y: number };

const FIT: Zoom = { scale: 1, fx: 0.5, fy: 0.5, x: 0, y: 0 };

/** What a press may land on and stay in the photo's own controls. */
const CHROME = "[data-viewer-chrome]";

/**
 * Which way a press that went from `start` to `end` steps: a mostly
 * sideways move of at least `gesture.swipe`, leftward to the next photo
 * and rightward to the previous one, as iOS Photos and Google Photos swipe.
 * `null` for a tap or a mostly vertical move.
 */
export function swipeStep(
  start: { x: number; y: number },
  end: { x: number; y: number },
): -1 | 1 | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < gesture.swipe || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 1 : -1;
}

/** The zoom held for `id` once `next` is applied: fitted for a new photo. */
function rezoom(
  held: { id: string | null; zoom: Zoom },
  id: string | null,
  next: Zoom | ((current: Zoom) => Zoom),
): { id: string | null; zoom: Zoom } {
  const current = held.id === id ? held.zoom : FIT;
  return { id, zoom: typeof next === "function" ? next(current) : next };
}

const clampScale = (scale: number): number =>
  Math.min(zoom.max, Math.max(1, scale));

/**
 * Photos opened large on web (#8280), for chat's, a task's and an album's:
 * the whole window, bare on the ground, with nothing to hunt for.
 *
 * - The top bar: whose and when (`lead`), which one of how many, the
 *   screen's own `actions` (Download), a "..." for the rest (`more`: Reply
 *   and Go to message in chat), and the close at the right edge, as Google
 *   Photos and Slack put theirs.
 * - Closing: the close, Escape, or a click anywhere that isn't the photo or
 *   a control, the dark around it included (`Viewer`).
 * - Stepping: the whole height of each side is a Previous or Next button,
 *   so the target is the side of the window, not a small arrow; the arrow
 *   keys and a swipe step too. All of them wrap at the ends, so a press
 *   never greys the control it was made on.
 * - Zoom: a click on the photo goes in, to `zoom.step` or the photo's own
 *   full size where that is larger, at the pointer, and moving the pointer
 *   shows the rest, as Google Photos and Medium zoom; a click again fits it.
 *   A trackpad pinch (a wheel with Ctrl), + and −, and the pill's buttons
 *   go in steps; 0 or Escape fits it, Escape closing only once it fits.
 * - Resting: once the mouse rests for `timing.viewerControlsRest`, the
 *   controls fade and leave the photo, as a video player's do. Moving or a
 *   key brings them back; they stay while the pointer is on one, the menu
 *   is open, or one has the keyboard's focus. A touch screen keeps them.
 *
 * - A video (#8280) plays in the same place with the browser's own
 *   controls, as Slack's and Discord's viewers play one. It starts by itself
 *   only when its tile opened the viewer, which was the press on Play; one
 *   stepped to waits for its play button, so nothing of it loads before.
 *   Space plays and pauses it, M mutes it and F fills the screen with it.
 *
 * Each photo is a plain `<img>` of its link and each video a `<video>`:
 * neither element runs a response as a page, and Next's optimiser would
 * drop a link's signature.
 */
export function MediaViewer({
  items,
  index,
  onIndex,
  onClose,
  label,
  lead,
  actions,
  more,
  strip = false,
  tileAttribute,
  refresh,
  coming = null,
}: {
  items: readonly MediaItem[];
  /** The open photo's place, or null while the viewer is closed. */
  index: number | null;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** What is open, for a screen reader. */
  label: string;
  /** The top bar's start: who sent it and when, or the album's name. */
  lead: ReactNode;
  /** Icon buttons before the "...": Download. */
  actions?: ReactNode;
  /** The "...": what else can be done with the photo. */
  more?: readonly MediaAction[];
  /** The others as thumbnails under the photo: a message's few. */
  strip?: boolean;
  /**
   * The attribute that marks each photo's tile with its id: closing gives
   * the focus to the tile of the photo it was showing, beside the one that
   * opened it where there is one.
   */
  tileAttribute: string;
  /**
   * A fresh link to an item, or null when there is none: asked once when a
   * video stops on an error (its link expired while it sat paused).
   */
  refresh?: (id: string) => Promise<string | null>;
  /** What stands in the place of one whose link is still coming. */
  coming?: ReactNode;
}) {
  const total = items.length;
  const item = index === null ? undefined : items[index];
  const [resting, setResting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const stage = useRef<HTMLDivElement | null>(null);
  // The stage again, as state: the portal draws it a render after opening,
  // so the pinch's listener waits for it.
  const [stageBox, setStageBox] = useState<HTMLDivElement | null>(null);
  const photo = useRef<HTMLImageElement | null>(null);
  const player = useRef<HTMLVideoElement | null>(null);
  // The press in progress: where it started, where it was last, and
  // whether it has moved past a tap. `dragged` keeps the last one's answer
  // for the click that follows its release.
  const press = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const dragged = useRef(false);
  const restTimer = useRef<number | undefined>(undefined);
  const overChrome = useRef(false);
  // What it showed last, for closing: by then nothing is open.
  const shown = useRef<string | null>(null);
  const showing = item?.id ?? null;
  // A "..." row waiting for the viewer to close: it runs once the focus is
  // back where the viewer gives it, never a frame later, which the focus
  // could lose to (#8361).
  const afterClose = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!showing) return;
    shown.current = showing;
    // A row whose close never came doesn't run on a later one.
    afterClose.current = null;
  }, [showing]);

  // The zoom belongs to the photo it was set on, so each photo opens fitted.
  const [zoomOf, setZoomOf] = useState<{ id: string | null; zoom: Zoom }>({
    id: null,
    zoom: FIT,
  });
  const scale = zoomOf.id === showing ? zoomOf.zoom : FIT;
  const zoomed = scale.scale > 1;
  // What the viewer opened on, until it steps away: a video there was
  // opened by its Play, so it plays; once left, it waits like any other.
  // "" is stepped away.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  if (showing !== null && openedOn === null) setOpenedOn(showing);
  if (showing !== null && openedOn && showing !== openedOn) setOpenedOn("");

  // Closed, it forgets: the next open is fitted, with its controls shown.
  if (
    showing === null &&
    (zoomOf.id !== null || resting || openedOn !== null)
  ) {
    setZoomOf({ id: null, zoom: FIT });
    setResting(false);
    setOpenedOn(null);
  }
  useEffect(() => {
    if (showing === null) window.clearTimeout(restTimer.current);
  }, [showing]);
  const setScale = (next: Zoom | ((current: Zoom) => Zoom)) =>
    setZoomOf((held) => rezoom(held, showing, next));

  // A window that changes size fits the photo again: the slide was worked
  // out for the old one.
  useEffect(() => {
    if (!showing) return;
    const fit = () => setZoomOf({ id: null, zoom: FIT });
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [showing]);

  useEffect(() => () => window.clearTimeout(restTimer.current), []);

  /** Where the photo slides to show the part at `fx`, `fy` at `next`. */
  function aim(next: number, fx: number, fy: number): Zoom {
    const box = stage.current;
    const img = photo.current;
    if (next <= 1 || !box || !img) return FIT;
    const overX = Math.max(0, img.offsetWidth * next - box.clientWidth);
    const overY = Math.max(0, img.offsetHeight * next - box.clientHeight);
    return {
      scale: next,
      fx,
      fy,
      x: (0.5 - fx) * overX,
      y: (0.5 - fy) * overY,
    };
  }

  /** A zoomed photo slid by a finger's move, no further than its edges. */
  function pan(current: Zoom, dx: number, dy: number): Zoom {
    const box = stage.current;
    const img = photo.current;
    if (current.scale <= 1 || !box || !img) return current;
    const overX = Math.max(
      0,
      img.offsetWidth * current.scale - box.clientWidth,
    );
    const overY = Math.max(
      0,
      img.offsetHeight * current.scale - box.clientHeight,
    );
    const clamp = (value: number, over: number) =>
      Math.min(over / 2, Math.max(-over / 2, value));
    const x = clamp(current.x + dx, overX);
    const y = clamp(current.y + dy, overY);
    return {
      ...current,
      x,
      y,
      fx: overX > 0 ? 0.5 - x / overX : 0.5,
      fy: overY > 0 ? 0.5 - y / overY : 0.5,
    };
  }

  /** Where across the stage a pointer is, 0 to 1 each way. */
  function across(clientX: number, clientY: number): [number, number] {
    const rect = stage.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return [0.5, 0.5];
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return [
      clamp((clientX - rect.left) / rect.width),
      clamp((clientY - rect.top) / rect.height),
    ];
  }

  const zoomBy = (factor: number) =>
    setScale((current) =>
      aim(clampScale(current.scale * factor), current.fx, current.fy),
    );

  // A trackpad's pinch comes as a wheel with Ctrl. It is held here, not by
  // React's wheel, which is passive and can't keep the browser's own zoom.
  useEffect(() => {
    const box = stageBox;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const [fx, fy] = across(event.clientX, event.clientY);
      setZoomOf((held) =>
        rezoom(held, showing, (current) =>
          aim(
            clampScale(current.scale * Math.exp(-event.deltaY * zoom.wheel)),
            fx,
            fy,
          ),
        ),
      );
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
    // `aim` and `across` read refs only.
  }, [stageBox, showing]);

  function wake() {
    window.clearTimeout(restTimer.current);
    setResting(false);
  }

  function onPointerMove(event: PointerEvent) {
    wake();
    overChrome.current =
      event.target instanceof Element && event.target.closest(CHROME) !== null;
    if (event.pointerType === "mouse" && !overChrome.current && !menuOpen) {
      restTimer.current = window.setTimeout(
        () => setResting(true),
        timing.viewerControlsRest,
      );
    }
    const from = press.current;
    if (zoomed && event.pointerType === "mouse") {
      // A mouse shows the part of the photo it points at, as Google Photos'
      // and Medium's zoom do.
      const [fx, fy] = across(event.clientX, event.clientY);
      setScale((current) => aim(current.scale, fx, fy));
    } else if (zoomed && from) {
      // A finger drags the photo along with it.
      const dx = event.clientX - from.lastX;
      const dy = event.clientY - from.lastY;
      setScale((current) => pan(current, dx, dy));
    }
    if (from) {
      from.lastX = event.clientX;
      from.lastY = event.clientY;
      if (
        Math.hypot(event.clientX - from.x, event.clientY - from.y) >
        gesture.drag
      ) {
        from.moved = true;
      }
    }
  }

  function step(delta: -1 | 1) {
    if (index === null || total < 2) return;
    onIndex((index + delta + total) % total);
  }

  function onKeyDown(event: KeyboardEvent) {
    wake();
    // Ctrl or ⌘ with + − 0 is the browser's own zoom, the page's to keep.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // The "..."'s rows take their own arrows, and a focused player its
    // arrows (a seek, the volume) and Space.
    if (
      event.target instanceof Element &&
      (event.target.closest('[role="menu"]') ||
        (event.target.closest("video") &&
          (event.key.startsWith("Arrow") || event.key === " ")))
    ) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (item?.video) {
      videoKey(event);
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(zoom.key);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(1 / zoom.key);
    } else if (event.key === "0") {
      event.preventDefault();
      setScale(FIT);
    }
  }

  /** Space, M and F on a video, as a video player's own keys. */
  function videoKey(event: KeyboardEvent) {
    const video = player.current;
    if (!video) return;
    // A focused button or the player answers its own Space.
    const ownSpace =
      event.target instanceof Element &&
      event.target.closest("button, a, video") !== null;
    if (event.key === " " && !ownSpace) {
      event.preventDefault();
      if (video.paused) tryPlay(video);
      else video.pause();
    } else if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      video.muted = !video.muted;
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      // A refused full screen (a frame that doesn't allow it) stays put.
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else {
        void video.requestFullscreen?.().catch(() => {});
      }
    }
  }

  function onPhotoClick(event: MouseEvent<HTMLImageElement>) {
    if (zoomed) {
      setScale(FIT);
      return;
    }
    const img = event.currentTarget;
    // In to the photo's own full size where that is past `zoom.step`.
    const full = img.offsetWidth > 0 ? img.naturalWidth / img.offsetWidth : 0;
    const [fx, fy] = across(event.clientX, event.clientY);
    setScale(aim(clampScale(Math.max(zoom.step, full)), fx, fy));
  }

  function onPressEnd(event: PointerEvent) {
    const from = press.current;
    press.current = null;
    dragged.current = Boolean(from?.moved);
    if (!from || zoomed) return;
    const delta = swipeStep(from, { x: event.clientX, y: event.clientY });
    if (delta !== null) step(delta);
  }

  const restClass = resting
    ? "fr:opacity-hidden fr:has-focus-visible:opacity-shown"
    : "fr:opacity-shown";
  const chromeClass = cn(
    "fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none",
    restClass,
  );

  const moreEntries: MenuEntry[] = (more ?? []).map((action) => ({
    label: action.label,
    track: "media-viewer: action label",
    icon: action.icon,
    onSelect: () => {
      afterClose.current = action.run;
      onClose();
    },
  }));

  return (
    <Viewer
      open={item !== undefined}
      onClose={onClose}
      label={label}
      onKeyDown={onKeyDown}
      onEscapeKeyDown={(event) => {
        if (!zoomed) return;
        event.preventDefault();
        setScale(FIT);
      }}
      returnFocus={(opener) => {
        if (!shown.current) return null;
        const tile = `[${tileAttribute}="${shown.current}"]`;
        return (
          opener?.parentElement?.querySelector<HTMLElement>(tile) ??
          document.querySelector<HTMLElement>(tile)
        );
      }}
      onClosed={() => {
        const run = afterClose.current;
        afterClose.current = null;
        run?.();
      }}
    >
      {item && index !== null ? (
        <div
          onPointerMove={onPointerMove}
          className={cn(
            "fr:@container fr:flex fr:min-h-0 fr:flex-1 fr:flex-col",
            resting && "fr:cursor-none",
          )}
        >
          <header
            data-viewer-chrome
            className={cn(
              // Narrow, the buttons close up, so the name keeps its room.
              "fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-3 fr:pr-3.5 fr:pl-5 fr:@max-two-up:gap-1 fr:@max-two-up:pl-3.5",
              chromeClass,
            )}
          >
            <div className="fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-3">
              {lead}
            </div>
            {total > 1 ? (
              <span className="fr:mr-2 fr:text-meta fr:text-text-muted fr:tabular-nums">
                {MESSAGE_WORDS.photoPlace(index + 1, total)}
              </span>
            ) : null}
            {actions}
            <MoreMenu
              label={MESSAGE_WORDS.photoMore}
              entries={moreEntries}
              onOpenChange={(open) => {
                setMenuOpen(open);
                if (open) wake();
              }}
            />
            <ViewerClose asChild>
              <IconButton label={CONTROL_WORDS.close}>
                <Symbol name="close" />
              </IconButton>
            </ViewerClose>
          </header>
          <div
            ref={(box) => {
              stage.current = box;
              setStageBox(box);
            }}
            data-testid="media-viewer-stage"
            onPointerDown={(event) => {
              dragged.current = false;
              // A press on a control is the control's: a swipe across a
              // side's Next would step twice, and one along a video's
              // scrubber is a seek.
              const onControl =
                event.target instanceof Element &&
                event.target.closest(`button, video, ${CHROME}`) !== null;
              press.current = onControl
                ? null
                : {
                    x: event.clientX,
                    y: event.clientY,
                    lastX: event.clientX,
                    lastY: event.clientY,
                    moved: false,
                  };
            }}
            onPointerUp={onPressEnd}
            onPointerCancel={() => {
              press.current = null;
            }}
            // Fitted, the browser keeps vertical panning and sideways is the
            // swipe's; zoomed, a finger's every move is the photo's.
            className={cn(
              "fr:relative fr:min-h-0 fr:flex-1 fr:overflow-hidden fr:select-none",
              zoomed ? "fr:touch-none" : "fr:touch-pan-y",
            )}
          >
            <div className="fr:absolute fr:inset-0 fr:flex fr:items-center fr:justify-center fr:px-viewer-side fr:py-3.5 fr:@max-two-up:px-control">
              {item.video && item.src ? (
                <ViewerVideo
                  key={item.id}
                  ref={player}
                  src={item.src}
                  poster={item.thumb}
                  label={item.alt}
                  autoPlay={item.id === openedOn}
                  refresh={refresh ? () => refresh(item.id) : undefined}
                />
              ) : item.src ? (
                // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that and drop its signature.
                <img
                  key={item.id}
                  ref={photo}
                  src={item.src}
                  alt={item.alt}
                  draggable={false}
                  onClick={(event) => {
                    // The end of a drag is not a click.
                    if (dragged.current) return;
                    onPhotoClick(event);
                  }}
                  style={{
                    transform: `translate(${scale.x}px, ${scale.y}px) scale(${scale.scale})`,
                  }}
                  className={cn(
                    "fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:object-contain fr:transition-transform fr:duration-micro fr:ease-out fr:motion-reduce:transition-none",
                    resting
                      ? "fr:cursor-none"
                      : zoomed
                        ? "fr:cursor-zoom-out"
                        : "fr:cursor-zoom-in",
                  )}
                />
              ) : (
                coming
              )}
            </div>
            {total > 1 && !zoomed ? (
              <>
                <SideStep
                  side="start"
                  label={
                    items[(index - 1 + total) % total]?.video
                      ? MESSAGE_WORDS.previousVideo
                      : MESSAGE_WORDS.previousPhoto
                  }
                  onStep={() => step(-1)}
                  className={chromeClass}
                />
                <SideStep
                  side="end"
                  label={
                    items[(index + 1) % total]?.video
                      ? MESSAGE_WORDS.nextVideo
                      : MESSAGE_WORDS.nextPhoto
                  }
                  onStep={() => step(1)}
                  className={chromeClass}
                />
              </>
            ) : null}
            {zoomed ? (
              <div
                data-viewer-chrome
                className={cn(
                  FLOAT_SURFACE_CLASS,
                  "fr:absolute fr:bottom-4 fr:left-1/2 fr:flex fr:-translate-x-1/2 fr:gap-1 fr:p-1",
                  chromeClass,
                )}
              >
                <IconButton
                  label={CONTROL_WORDS.zoomOut}
                  onClick={() => zoomBy(1 / zoom.key)}
                >
                  <Symbol name="minus" />
                </IconButton>
                <IconButton
                  label={CONTROL_WORDS.zoomIn}
                  disabled={scale.scale >= zoom.max}
                  onClick={() => zoomBy(zoom.key)}
                >
                  <Symbol name="plus" />
                </IconButton>
              </div>
            ) : null}
          </div>
          {strip && total > 1 ? (
            <div
              data-viewer-chrome
              className={cn(
                "fr:flex fr:shrink-0 fr:justify-center fr:gap-2 fr:pb-4.5",
                chromeClass,
              )}
            >
              {items.map((thumb, place) => (
                <button
                  key={thumb.id}
                  type="button"
                  aria-label={
                    thumb.video
                      ? MESSAGE_WORDS.showVideo(place + 1, total)
                      : MESSAGE_WORDS.showPhoto(place + 1, total)
                  }
                  aria-current={place === index ? "true" : undefined}
                  onClick={() => onIndex(place)}
                  className={cn(
                    "fr:relative fr:size-control-large fr:cursor-pointer fr:overflow-hidden fr:rounded-chip fr:border fr:bg-fill-active fr:p-0",
                    place === index
                      ? "fr:border-text"
                      : "fr:border-line fr:hover:border-line-strong",
                    FOCUS_CLASS,
                  )}
                >
                  {thumb.thumb || (!thumb.video && thumb.src) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, as above.
                    <img
                      src={thumb.thumb || thumb.src || undefined}
                      alt=""
                      className="fr:block fr:size-full fr:object-cover"
                    />
                  ) : null}
                  {thumb.video ? <PlayMark small /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Viewer>
  );
}

/** Plays a video, letting a refused play (no press to allow it) pass. */
function tryPlay(video: HTMLVideoElement) {
  void video.play()?.catch(() => {});
}

/**
 * A video in the viewer: the browser's own player on the link it started
 * with, so a refetch that mints a new link never restarts it. When it stops
 * on an error (a link that expired while it sat paused, or a file this
 * browser can't decode), it asks `refresh` for a fresh link once and goes on
 * from where it stopped; when there is none, the same one, or the fresh one
 * fails too, it says so, and the top bar's Download still has the file.
 */
function ViewerVideo({
  ref,
  src,
  poster,
  label,
  autoPlay,
  refresh,
}: {
  ref: RefObject<HTMLVideoElement | null>;
  src: string;
  poster?: string;
  label: string;
  autoPlay: boolean;
  refresh?: () => Promise<string | null>;
}) {
  const [playing, setPlaying] = useState(src);
  const [failed, setFailed] = useState(false);
  // Where it stopped when it failed: set while the one retry runs.
  const retry = useRef<{ at: number } | null>(null);
  // A fresh link goes on playing: it was playing, or pressed, when it
  // failed, and a video stepped to has no autoplay to start it again.
  useEffect(() => {
    if (playing !== src && retry.current) {
      if (ref.current) tryPlay(ref.current);
    }
  }, [playing, src, ref]);
  if (failed) {
    return (
      <p
        role="status"
        data-viewer-hold
        className="fr:m-0 fr:text-meta fr:text-text-muted"
      >
        {MESSAGE_WORDS.videoFailed}
      </p>
    );
  }
  return (
    <video
      ref={ref}
      src={playing}
      poster={poster}
      aria-label={label}
      controls
      autoPlay={autoPlay}
      playsInline
      // Nothing of a video loads until it is asked to play.
      preload={autoPlay ? "auto" : "none"}
      onLoadedMetadata={(event) => {
        const at = retry.current?.at;
        if (at != null && at > 0) event.currentTarget.currentTime = at;
      }}
      onPlaying={() => {
        retry.current = null;
      }}
      onError={(event) => {
        if (retry.current || !refresh) {
          setFailed(true);
          return;
        }
        retry.current = { at: event.currentTarget.currentTime };
        void refresh()
          .then((fresh) => {
            if (!fresh || fresh === playing) setFailed(true);
            else setPlaying(fresh);
          })
          .catch(() => setFailed(true));
      }}
      // With no first frame and nothing loaded it has no size of its own,
      // so it takes the stage rather than a small black strip.
      className={cn(
        "fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:bg-ground",
        poster ? null : "fr:size-full",
      )}
    />
  );
}

/**
 * A side of the stage as one tall button (Previous or Next), its arrow drawn
 * as an icon button in the middle, lit while the pointer is anywhere on the
 * side, as Google Photos' sides are. In a narrow window (a phone's, or a
 * half screen) it narrows to the arrow, so the width is the photo's; a
 * swipe steps there too.
 */
function SideStep({
  side,
  label,
  onStep,
  className,
}: {
  side: "start" | "end";
  label: string;
  onStep: () => void;
  className: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-viewer-chrome
      onClick={onStep}
      className={cn(
        "fr:group fr:absolute fr:inset-y-0 fr:grid fr:w-viewer-side fr:cursor-pointer fr:@max-two-up:w-control fr:place-items-center fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-muted fr:outline-none",
        side === "start" ? "fr:left-0" : "fr:right-0",
        // Narrowed to its arrow's 36, a finger still gets 44.
        REACH_CLASS,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "fr:grid fr:size-control fr:place-items-center fr:rounded-button fr:transition-colors fr:group-hover:bg-fill-hover fr:group-hover:text-text fr:group-active:bg-fill-active fr:[&>svg]:size-icon",
          // The ring a keyboard's focus draws, on the arrow it lands on.
          "fr:group-focus-visible:outline-3 fr:group-focus-visible:outline-offset-2 fr:group-focus-visible:outline-focus",
        )}
      >
        {side === "start" ? <Symbol name="back" /> : <Symbol name="open" />}
      </span>
    </button>
  );
}
