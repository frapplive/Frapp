import { zoom } from "@repo/theme/tokens";

/**
 * How a photo is zoomed and moved about, on web and the phone.
 *
 * Every function here is a worklet: the phone's gestures call them on the UI
 * thread. Anywhere else the `"worklet"` directive is an inert string.
 *
 * The photo is drawn with `translate(x, y) scale(scale)` about the middle of
 * the stage it is in, so `x` and `y` are offsets from that middle, and a focal
 * point is given from it too.
 */
export interface ZoomState {
  scale: number;
  x: number;
  y: number;
}

export const UNZOOMED: ZoomState = { scale: 1, x: 0, y: 0 };

/** The closest it can be zoomed in. */
export const MAX_SCALE = zoom.max;
/**
 * How far a pinch may shrink the image below its fitted size while the
 * fingers are down. It springs back to fitted on release: the give tells the
 * member the image is already as small as it goes.
 */
export const MIN_PINCH_SCALE = 0.75;
/** Where a double-tap on a fitted image zooms to: where web's click goes. */
export const DOUBLE_TAP_SCALE = zoom.step;

function clamp(value: number, min: number, max: number): number {
  "worklet";
  return Math.min(Math.max(value, min), max);
}

/**
 * Scale by `factor`, keeping the point under the focal point where it is.
 * That is what makes a pinch zoom into the fingers rather than the middle.
 */
export function zoomAbout(
  state: ZoomState,
  factor: number,
  focalX: number,
  focalY: number,
): ZoomState {
  "worklet";
  const scale = clamp(state.scale * factor, MIN_PINCH_SCALE, MAX_SCALE);
  const ratio = scale / state.scale;
  return {
    scale,
    x: focalX - ratio * (focalX - state.x),
    y: focalY - ratio * (focalY - state.y),
  };
}

export interface Size {
  width: number;
  height: number;
}

/**
 * The size the image is drawn at when fitted: `resizeMode="contain"` scales
 * it to fit the stage, so it letterboxes one way or the other. Until the image
 * reports its natural size (zero), the stage stands in for it.
 */
export function fittedSize(natural: Size, stage: Size): Size {
  "worklet";
  if (natural.width <= 0 || natural.height <= 0) return stage;
  const fit = Math.min(
    stage.width / natural.width,
    stage.height / natural.height,
  );
  return { width: natural.width * fit, height: natural.height * fit };
}

/** How far a zoomed photo can slide each way before its edge meets the stage's. */
function room(scale: number, stage: Size, content: Size) {
  "worklet";
  return {
    x: Math.max(0, (scale * content.width - stage.width) / 2),
    y: Math.max(0, (scale * content.height - stage.height) / 2),
  };
}

/**
 * Where the photo comes to rest: back to fitted if it was shrunk, otherwise
 * pulled back until its edges meet the stage's, or in the middle on an axis
 * where it is still smaller than the stage. The bound is the drawn photo
 * (`content`, from {@link fittedSize}), not the stage: a letterboxed one is
 * shorter than the stage, and could be dragged off into empty space.
 */
export function settle(
  state: ZoomState,
  stage: Size,
  content: Size,
): ZoomState {
  "worklet";
  if (state.scale <= 1) return UNZOOMED;
  const most = room(state.scale, stage, content);
  return {
    scale: state.scale,
    x: clamp(state.x, -most.x, most.x),
    y: clamp(state.y, -most.y, most.y),
  };
}

/**
 * At this scale, showing the part of the photo that is `at` across the stage,
 * 0 to 1 each way: a mouse's place, which reaches an edge as the pointer does.
 */
export function aimAt(
  scale: number,
  at: readonly [number, number],
  stage: Size,
  content: Size,
): ZoomState {
  "worklet";
  const to = clamp(scale, 1, MAX_SCALE);
  if (to === 1) return UNZOOMED;
  const most = room(to, stage, content);
  return {
    scale: to,
    x: (1 - 2 * at[0]) * most.x,
    y: (1 - 2 * at[1]) * most.y,
  };
}

/** A double-tap zooms a fitted image into the tapped point, and fits a zoomed one. */
export function toggleZoom(
  state: ZoomState,
  focalX: number,
  focalY: number,
  stage: Size,
  content: Size,
): ZoomState {
  "worklet";
  if (state.scale > 1) return UNZOOMED;
  return settle(
    zoomAbout(state, DOUBLE_TAP_SCALE / state.scale, focalX, focalY),
    stage,
    content,
  );
}
