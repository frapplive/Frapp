"use client";

import { gesture, zoom as limits } from "@repo/theme/tokens";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTO_LOAD_FAILED,
} from "@repo/validation";
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { floatPanelClass } from "../float/float.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { IconButton, IconLink } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { MoreMenu } from "../menu/menu.web";
import { PlayMark } from "../play-mark/play-mark.web";
import { Symbol } from "../symbol/symbol.web";
import { Viewer, ViewerClose } from "../viewer/viewer.web";
import type { PhotoViewerLook } from "./photo-viewer.look";
import {
  type PhotoAction,
  type PhotoLink,
  photoPlace,
  type PhotoViewerProps as Shared,
  type ViewerPhoto,
} from "./photo-viewer.model";
import { ViewerFailed } from "./viewer-failed.web";
import { ShownPhoto } from "./viewer-photo.web";
import { useResting } from "./viewer-resting.web";
import { tryPlay, ViewerVideo } from "./viewer-video.web";
import { across, useViewerZoom } from "./viewer-zoom.web";

export type { PhotoAction, PhotoLink } from "./photo-viewer.model";

const uiClass = webLook<PhotoViewerLook>("photo-viewer");

/** One it steps through: its link is null while that is still coming. */
export type WebViewerPhoto = ViewerPhoto<string | null> & {
  /** It plays, with the browser's own controls, and doesn't zoom. */
  video?: boolean;
};

export type PhotoViewerProps = Omit<Shared<string | null>, "photos"> & {
  photos: readonly WebViewerPhoto[];
  /** What is open, for a screen reader; the photo's own name when left out. */
  label?: string;
  /** Before the title: who sent it. */
  lead?: ReactNode;
  /** Under the title: when it was sent. */
  meta?: ReactNode;
  /** One that `leaves` is a row of the "..."; the rest are in the top bar. */
  actions?: readonly (PhotoAction | PhotoLink)[];
  /** The others as thumbnails under the photo: a message's few. */
  strip?: boolean;
  /**
   * The attribute that marks each photo's tile with its id. Closing gives the
   * focus to the tile of the photo it was showing, beside the one that opened
   * it where there is one.
   */
  tileAttribute: string;
  /**
   * A fresh link to one, or null when there is none: asked once when a photo
   * or a video fails (its link expired). The photos come again with it.
   */
  refresh?: (id: string) => Promise<string | null>;
  /** What stands in the place of one whose link is still coming. */
  coming?: ReactNode;
  /** The page's address names the photo shown (an album's). */
  addressed?: boolean;
};

/** What a press may land on and stay in the viewer's own controls. */
const CHROME = "[data-viewer-chrome]";

const FADES_CLASS =
  "fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none";
const SHOWN_CLASS = `${FADES_CLASS} fr:opacity-shown`;
const RESTING_CLASS = `${FADES_CLASS} fr:opacity-hidden fr:has-focus-visible:opacity-shown`;

const FRAME_CLASS = "fr:@container fr:flex fr:min-h-0 fr:flex-1 fr:flex-col";
// Narrow, the buttons close up, so the name keeps its room.
const TOP_CLASS = "fr:@max-two-up:gap-1 fr:@max-two-up:pl-3.5";
const PLACE_CLASS = "fr:mr-2 fr:tabular-nums";
const STAGE_CLASS =
  "fr:relative fr:min-h-0 fr:flex-1 fr:overflow-hidden fr:select-none";
const MIDDLE_CLASS =
  "fr:absolute fr:inset-0 fr:flex fr:items-center fr:justify-center fr:px-viewer-side fr:py-3.5 fr:@max-two-up:px-control";
const PILL_CLASS =
  "fr:absolute fr:bottom-4 fr:left-1/2 fr:-translate-x-1/2 fr:flex-row fr:gap-1 fr:p-1";
// Narrowed to its arrow's 36, a finger still gets 44.
const SIDE_CLASS = `fr:group fr:absolute fr:inset-y-0 fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:outline-none fr:@max-two-up:w-control ${REACH_CLASS}`;
// Lit while the pointer is anywhere on its side; the keyboard's ring is on it.
const ARROW_CLASS =
  "fr:transition-colors fr:group-hover:bg-fill-hover fr:group-hover:text-text fr:group-active:bg-fill-active fr:group-focus-visible:outline-3 fr:group-focus-visible:outline-offset-2 fr:group-focus-visible:outline-focus fr:[&>svg]:size-icon";
const THUMB_CLASS = `fr:relative fr:cursor-pointer fr:p-0 ${FOCUS_CLASS}`;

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

/**
 * Photos opened large on web (#8280): a message's, a task's and an album's,
 * over the whole window, bare on the ground.
 *
 * - The top bar: what it is from, which one of how many, what can be done with
 *   it, and the close at the right edge, as Google Photos and Slack put
 *   theirs.
 * - Closing: the close, Escape, the browser's Back, or a click anywhere that
 *   isn't the photo or a control, the dark around it included (`Viewer`).
 * - Stepping: the whole height of each side is a Previous or Next button,
 *   so the target is the side of the window, not a small arrow; the arrow
 *   keys and a swipe step too. All of them wrap at the ends, so a press
 *   never greys the control it was made on.
 * - Zoom: a click on the photo goes in, to `zoom.step` or the photo's own
 *   full size where that is larger, at the pointer, and moving the pointer
 *   shows the rest, as Google Photos and Medium zoom; a click again fits it.
 *   A trackpad pinch, + and −, and the pill's buttons go in steps; 0 or
 *   Escape fits it, Escape closing only once it fits.
 * - Resting: once the mouse rests, the controls fade and leave the photo.
 *   Moving or a key brings them back; they stay while the pointer is on one,
 *   the menu is open, or one has the keyboard's focus. A touch screen keeps
 *   them.
 * - A video plays in the same place with the browser's own controls, as
 *   Slack's and Discord's viewers play one. It starts by itself only when its
 *   tile opened the viewer, which was the press on Play; one stepped to waits
 *   for its play button, so nothing of it loads before. Space plays and pauses
 *   it, M mutes it and F fills the screen with it.
 *
 * Each photo is a plain `<img>` of its link and each video a `<video>`:
 * neither element runs a response as a page, and Next's optimiser would
 * drop a link's signature.
 */
export function PhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
  title,
  label,
  lead,
  meta,
  actions = [],
  strip = false,
  tileAttribute,
  refresh,
  coming = null,
  addressed,
}: PhotoViewerProps) {
  const total = photos.length;
  const index =
    openId === null ? -1 : photos.findIndex(({ id }) => id === openId);
  const photo = photos[index];
  const showing = photo?.id ?? null;

  // One that has gone from the list closes the viewer.
  const lost = openId !== null && index === -1;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [resting, wake, moved] = useResting(showing !== null);
  // State, not a ref: the portal draws it a render after opening.
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const player = useRef<HTMLVideoElement | null>(null);
  const [zoom, zoomed] = useViewerZoom({ showing, stage, photoRef });
  const isZoomed = zoom.scale > 1;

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

  // What it showed last, for closing: by then nothing is open.
  const shown = useRef<string | null>(null);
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

  // What the viewer opened on, until it steps away: a video there was
  // opened by its Play, so it plays; once left, it waits like any other.
  // "" is stepped away.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  if (showing === null) {
    if (openedOn !== null) setOpenedOn(null);
  } else if (openedOn === null) setOpenedOn(showing);
  else if (openedOn && showing !== openedOn) setOpenedOn("");

  function step(delta: -1 | 1) {
    if (index === -1 || total < 2) return;
    onShow(photos[(index + delta + total) % total]!.id);
  }

  function onPointerMove(event: PointerEvent) {
    const mouse = event.pointerType === "mouse";
    const overChrome =
      event.target instanceof Element && event.target.closest(CHROME) !== null;
    moved(mouse && !overChrome && !menuOpen);
    const from = press.current;
    if (isZoomed && mouse) zoomed.look(across(stage, event));
    if (!from) return;
    if (isZoomed && !mouse) {
      zoomed.drag(event.clientX - from.lastX, event.clientY - from.lastY);
    }
    from.lastX = event.clientX;
    from.lastY = event.clientY;
    from.moved ||=
      Math.hypot(event.clientX - from.x, event.clientY - from.y) > gesture.drag;
  }

  function onPressStart(event: PointerEvent) {
    dragged.current = false;
    // A press on a control is the control's: a swipe across a side's Next
    // would step twice, and one along a video's scrubber is a seek.
    const onControl =
      event.target instanceof Element &&
      event.target.closest(`button, video, ${CHROME}`) !== null;
    const { clientX: x, clientY: y } = event;
    press.current = onControl
      ? null
      : { x, y, lastX: x, lastY: y, moved: false };
  }

  function onPressEnd(event: PointerEvent) {
    const from = press.current;
    press.current = null;
    dragged.current = Boolean(from?.moved);
    if (!from || isZoomed) return;
    const delta = swipeStep(from, { x: event.clientX, y: event.clientY });
    if (delta !== null) step(delta);
  }

  function onPhotoClick(event: MouseEvent<HTMLImageElement>) {
    // The end of a drag is not a click.
    if (dragged.current) return;
    if (isZoomed) {
      zoomed.fit();
      return;
    }
    const img = event.currentTarget;
    // In to the photo's own full size where that is past `zoom.step`.
    const full = img.offsetWidth > 0 ? img.naturalWidth / img.offsetWidth : 0;
    zoomed.to(Math.max(limits.step, full), across(stage, event));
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
    const does: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      ...(photo?.video
        ? videoKeys(event, player.current)
        : {
            "+": () => zoomed.by(limits.key),
            "=": () => zoomed.by(limits.key),
            "-": () => zoomed.by(1 / limits.key),
            _: () => zoomed.by(1 / limits.key),
            "0": zoomed.fit,
          }),
    };
    const run = does[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  }

  const chromeClass = resting ? RESTING_CLASS : SHOWN_CLASS;
  const place = photoPlace(index, total);

  return (
    <Viewer
      open={photo !== undefined}
      onClose={onClose}
      addressed={addressed}
      label={label ?? photo?.label ?? ""}
      onKeyDown={onKeyDown}
      onEscapeKeyDown={(event) => {
        if (!isZoomed) return;
        event.preventDefault();
        zoomed.fit();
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
      {photo ? (
        <div
          onPointerMove={onPointerMove}
          className={resting ? `${FRAME_CLASS} fr:cursor-none` : FRAME_CLASS}
        >
          <header
            data-viewer-chrome
            className={uiClass("top", {}, `${TOP_CLASS} ${chromeClass}`)}
          >
            {lead}
            <div className={uiClass("from")}>
              <div className={uiClass("name", {}, "fr:truncate")}>{title}</div>
              {meta ? (
                <div className={uiClass("meta", {}, "fr:truncate")}>{meta}</div>
              ) : null}
            </div>
            {place ? (
              <span className={uiClass("place", {}, PLACE_CLASS)}>{place}</span>
            ) : null}
            {actions.map((action) =>
              "link" in action || !action.leaves ? (
                <TopAction key={action.label} action={action} />
              ) : null,
            )}
            <MoreMenu
              label={MESSAGE_WORDS.photoMore}
              entries={actions.flatMap((action) =>
                "link" in action || !action.leaves
                  ? []
                  : {
                      label: action.label,
                      track: action.track ?? action.label,
                      icon: action.symbol,
                      onSelect: () => {
                        afterClose.current = action.onPress;
                        onClose();
                      },
                    },
              )}
              onOpenChange={(open) => {
                setMenuOpen(open);
                if (open) wake();
              }}
            />
            <ViewerClose asChild>
              <IconButton symbol="close" label={CONTROL_WORDS.close} />
            </ViewerClose>
          </header>
          <div
            ref={setStage}
            data-testid="photo-viewer-stage"
            onPointerDown={onPressStart}
            onPointerUp={onPressEnd}
            onPointerCancel={() => {
              press.current = null;
            }}
            // Fitted, the browser keeps vertical panning and sideways is the
            // swipe's; zoomed, a finger's every move is the photo's.
            className={`${STAGE_CLASS} ${isZoomed ? "fr:touch-none" : "fr:touch-pan-y"}`}
          >
            <div className={MIDDLE_CLASS}>
              {photo.broken ? (
                <ViewerFailed>{PHOTO_LOAD_FAILED}</ViewerFailed>
              ) : !photo.original ? (
                coming
              ) : photo.video ? (
                <ViewerVideo
                  key={photo.id}
                  ref={player}
                  src={photo.original}
                  poster={photo.preview ?? undefined}
                  label={photo.label}
                  autoPlay={photo.id === openedOn}
                  refresh={refresh ? () => refresh(photo.id) : undefined}
                />
              ) : (
                <ShownPhoto
                  key={photo.id}
                  ref={photoRef}
                  src={photo.original}
                  label={photo.label}
                  refresh={refresh ? () => refresh(photo.id) : undefined}
                  zoom={zoom}
                  resting={resting}
                  onClick={onPhotoClick}
                />
              )}
            </div>
            {total > 1 && !isZoomed ? (
              <>
                <SideStep
                  side="start"
                  to={photos[(index - 1 + total) % total]!}
                  onStep={() => step(-1)}
                  fadeClass={chromeClass}
                />
                <SideStep
                  side="end"
                  to={photos[(index + 1) % total]!}
                  onStep={() => step(1)}
                  fadeClass={chromeClass}
                />
              </>
            ) : null}
            {isZoomed ? (
              <div
                data-viewer-chrome
                className={floatPanelClass(`${PILL_CLASS} ${chromeClass}`)}
              >
                <IconButton
                  symbol="minus"
                  label={CONTROL_WORDS.zoomOut}
                  onClick={() => zoomed.by(1 / limits.key)}
                />
                <IconButton
                  symbol="plus"
                  label={CONTROL_WORDS.zoomIn}
                  disabled={zoom.scale >= limits.max}
                  onClick={() => zoomed.by(limits.key)}
                />
              </div>
            ) : null}
          </div>
          {strip && total > 1 ? (
            <div
              data-viewer-chrome
              className={uiClass("strip", {}, chromeClass)}
            >
              {photos.map((each, at) => (
                <Thumb
                  key={each.id}
                  photo={each}
                  label={
                    each.video
                      ? MESSAGE_WORDS.showVideo(at + 1, total)
                      : MESSAGE_WORDS.showPhoto(at + 1, total)
                  }
                  open={at === index}
                  onOpen={() => onShow(each.id)}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Viewer>
  );
}

/** Space, M and F on a video, as a video player's own keys. */
function videoKeys(
  event: KeyboardEvent,
  video: HTMLVideoElement | null,
): Record<string, () => void> {
  if (!video) return {};
  const mute = () => {
    video.muted = !video.muted;
  };
  // A refused full screen (a frame that doesn't allow it) stays put.
  const fill = () =>
    void (
      document.fullscreenElement
        ? document.exitFullscreen()
        : video.requestFullscreen?.()
    )?.catch(() => {});
  // A focused button or the player answers its own Space.
  const ownSpace =
    event.target instanceof Element &&
    event.target.closest("button, a, video") !== null;
  return {
    m: mute,
    M: mute,
    f: fill,
    F: fill,
    ...(ownSpace
      ? {}
      : { " ": () => (video.paused ? tryPlay(video) : video.pause()) }),
  };
}

/** One in the top bar: a button, greyed and keeping the focus while busy. */
function TopAction({ action }: { action: PhotoAction | PhotoLink }) {
  const said = {
    symbol: action.symbol,
    label: action.label,
    track: action.track ?? action.label,
  };
  return "link" in action ? (
    <IconLink {...said} href={action.link.href} download={action.link.name} />
  ) : (
    <IconButton
      {...said}
      aria-disabled={action.busy || undefined}
      onClick={() => {
        if (!action.busy) action.onPress();
      }}
    />
  );
}

/**
 * A side of the stage as one tall button (Previous or Next), its arrow drawn
 * as an icon button in the middle, as Google Photos' sides are. In a narrow
 * window it narrows to the arrow, so the width is the photo's; a swipe steps
 * there too.
 */
function SideStep({
  side,
  to,
  onStep,
  fadeClass,
}: {
  side: "start" | "end";
  /** The one it steps to. */
  to: WebViewerPhoto;
  onStep: () => void;
  fadeClass: string;
}) {
  const back = side === "start";
  const label = back
    ? to.video
      ? MESSAGE_WORDS.previousVideo
      : MESSAGE_WORDS.previousPhoto
    : to.video
      ? MESSAGE_WORDS.nextVideo
      : MESSAGE_WORDS.nextPhoto;
  return (
    <button
      type="button"
      aria-label={label}
      data-viewer-chrome
      onClick={onStep}
      className={uiClass(
        "side",
        {},
        `${SIDE_CLASS} ${back ? "fr:left-0" : "fr:right-0"} ${fadeClass}`,
      )}
    >
      <span aria-hidden="true" className={uiClass("arrow", {}, ARROW_CLASS)}>
        <Symbol name={back ? "back" : "open"} />
      </span>
    </button>
  );
}

function Thumb({
  photo,
  label,
  open,
  onOpen,
}: {
  photo: WebViewerPhoto;
  label: string;
  open: boolean;
  onOpen: () => void;
}) {
  // A video with no first frame has only its play mark.
  const src = photo.preview || (photo.video ? null : photo.original);
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={open ? "true" : undefined}
      onClick={onOpen}
      className={uiClass(
        "thumb",
        open ? { now: "open" } : { hover: "thumb" },
        THUMB_CLASS,
      )}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="fr:block fr:size-full fr:object-cover"
        />
      ) : null}
      {photo.video ? <PlayMark size="small" /> : null}
    </button>
  );
}
